import path from 'node:path';
import { verify as sigstoreVerify } from 'sigstore';
import type { SerializedBundle } from '@sigstore/bundle';
import type { SlsaVerificationResult } from './types.js';
import { APP_VERSION } from './version.js';

export const GITHUB_OIDC_ISSUER = 'https://token.actions.githubusercontent.com';
export const SLSA_PROVENANCE_PREDICATE_TYPE = 'https://slsa.dev/provenance/v1';
export const IN_TOTO_STATEMENT_TYPE = 'https://in-toto.io/Statement/v1';
export const DEFAULT_RELEASE_WORKFLOW_PATH = '.github/workflows/release.yml';

export interface SlsaPolicy {
  artifactSha256: string;
  artifactName?: string;
  expectedRepo: string;
  expectedWorkflowPath: string;
  expectedTagRef: string;
}

export interface FetchAttestationBundlesParams {
  expectedRepo: string;
  expectedTag: string;
  artifactSha256: string;
  bundleUrl?: string;
  allowCustomBundleUrl?: boolean;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}

export interface VerifySlsaAttestationParams {
  artifactSha256: string;
  artifactName?: string;
  expectedRepo: string;
  expectedTag: string;
  expectedWorkflowPath?: string;
  bundleUrl?: string;
  allowCustomBundleUrl?: boolean;
  tufCachePath?: string;
  fetchImpl?: typeof fetch;
  userAgent?: string;
}

export type SlsaAttestationVerifier = (
  params: VerifySlsaAttestationParams
) => Promise<SlsaVerificationResult>;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isExpectedReleaseBundleUrl(
  url: string,
  expectedRepo: string,
  expectedTag: string
): boolean {
  const prefix = `https://github.com/${expectedRepo}/releases/download/${expectedTag}/`.toLowerCase();
  return url.trim().toLowerCase().startsWith(prefix);
}

/**
 * Parse Sigstore bundle payloads from `.sigstore.json`, `.intoto.jsonl`,
 * or GitHub Attestations API `{ attestations: [{ bundle }] }` responses.
 */
export function parseSigstoreBundles(rawText: string): unknown[] {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return [];
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (Array.isArray(parsed)) {
      return parsed;
    }
    if (parsed && typeof parsed === 'object') {
      const rec = parsed as Record<string, unknown>;
      if (Array.isArray(rec.attestations)) {
        return rec.attestations
          .map((item) =>
            item && typeof item === 'object' && 'bundle' in item
              ? (item as { bundle: unknown }).bundle
              : null
          )
          .filter((b): b is unknown => Boolean(b));
      }
      return [parsed];
    }
  } catch {
    // Fall through to newline-delimited JSON (.intoto.jsonl)
  }

  const bundles: unknown[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const lineTrimmed = line.trim();
    if (!lineTrimmed) continue;
    const item = JSON.parse(lineTrimmed) as unknown;
    if (item && typeof item === 'object') {
      bundles.push(item);
    }
  }
  return bundles;
}

/**
 * Validate the in-toto DSSE statement inside a Sigstore bundle against pinned SLSA policy.
 */
export function validateSlsaStatementPolicy(
  bundle: unknown,
  policy: SlsaPolicy
): SlsaVerificationResult {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) {
    throw new Error('Invalid Sigstore bundle: expected an object.');
  }

  const envelope = (bundle as { dsseEnvelope?: unknown }).dsseEnvelope;
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new Error('Sigstore bundle does not contain a dsseEnvelope.');
  }

  const envRec = envelope as { payloadType?: unknown; payload?: unknown };
  if (envRec.payloadType !== 'application/vnd.in-toto+json') {
    throw new Error(
      `Unexpected DSSE payloadType "${String(envRec.payloadType)}" (expected application/vnd.in-toto+json).`
    );
  }
  if (typeof envRec.payload !== 'string' || !envRec.payload.trim()) {
    throw new Error('DSSE envelope is missing base64 payload.');
  }

  let statement: Record<string, unknown>;
  try {
    const decoded = Buffer.from(envRec.payload, 'base64').toString('utf8');
    statement = JSON.parse(decoded) as Record<string, unknown>;
  } catch (err) {
    throw new Error(
      `Failed to decode in-toto DSSE payload: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (statement._type !== IN_TOTO_STATEMENT_TYPE) {
    throw new Error(
      `Unexpected in-toto statement _type "${String(statement._type)}" (expected ${IN_TOTO_STATEMENT_TYPE}).`
    );
  }
  if (statement.predicateType !== SLSA_PROVENANCE_PREDICATE_TYPE) {
    throw new Error(
      `Unexpected SLSA predicateType "${String(statement.predicateType)}" (expected ${SLSA_PROVENANCE_PREDICATE_TYPE}).`
    );
  }

  const subjects = Array.isArray(statement.subject) ? statement.subject : [];
  if (subjects.length === 0) {
    throw new Error('in-toto statement has no subjects.');
  }

  const expectedDigest = policy.artifactSha256.trim().toLowerCase();
  const matchingSubject = subjects.find((subj) => {
    if (!subj || typeof subj !== 'object') return false;
    const s = subj as { name?: unknown; digest?: { sha256?: unknown } };
    const sha = typeof s.digest?.sha256 === 'string' ? s.digest.sha256.trim().toLowerCase() : '';
    if (sha !== expectedDigest) return false;
    if (policy.artifactName && typeof s.name === 'string' && s.name.trim()) {
      const base = path.posix.basename(s.name.trim().replace(/\\/g, '/'));
      if (base !== policy.artifactName) {
        return false;
      }
    }
    return true;
  });

  if (!matchingSubject) {
    throw new Error(
      `SLSA statement subject does not match SHA-256 ${expectedDigest}${
        policy.artifactName ? ` (${policy.artifactName})` : ''
      }.`
    );
  }

  const predicate = statement.predicate as
    | {
        buildDefinition?: {
          externalParameters?: {
            workflow?: {
              repository?: unknown;
              path?: unknown;
              ref?: unknown;
            };
          };
        };
      }
    | undefined;

  const workflow = predicate?.buildDefinition?.externalParameters?.workflow;
  if (!workflow || typeof workflow !== 'object' || Array.isArray(workflow)) {
    throw new Error(
      'SLSA provenance predicate is missing buildDefinition.externalParameters.workflow.'
    );
  }

  const expectedRepoUrl = `https://github.com/${policy.expectedRepo}`.toLowerCase();
  const actualRepo =
    typeof workflow.repository === 'string' ? workflow.repository.trim().toLowerCase() : '';
  if (actualRepo !== expectedRepoUrl) {
    throw new Error(
      `SLSA provenance repository mismatch: expected "${expectedRepoUrl}", got "${String(
        workflow.repository
      )}".`
    );
  }

  const actualPath = typeof workflow.path === 'string' ? workflow.path.trim() : '';
  if (actualPath !== policy.expectedWorkflowPath) {
    throw new Error(
      `SLSA provenance workflow path mismatch: expected "${policy.expectedWorkflowPath}", got "${actualPath}".`
    );
  }

  const actualRef = typeof workflow.ref === 'string' ? workflow.ref.trim() : '';
  if (actualRef !== policy.expectedTagRef) {
    throw new Error(
      `SLSA provenance source ref mismatch: expected "${policy.expectedTagRef}", got "${actualRef}".`
    );
  }

  return {
    verified: true,
    source: 'release-asset',
    predicateType: SLSA_PROVENANCE_PREDICATE_TYPE,
    issuer: GITHUB_OIDC_ISSUER,
    signerWorkflow: `${policy.expectedRepo}/${policy.expectedWorkflowPath}`,
    sourceRef: policy.expectedTagRef,
    subjectDigest: expectedDigest,
  };
}

export async function fetchAttestationBundles(
  params: FetchAttestationBundlesParams
): Promise<{ source: 'release-asset' | 'github-api'; bundles: unknown[] }> {
  const fetchImpl = params.fetchImpl || globalThis.fetch;
  const userAgent = params.userAgent || `agy-claude-plugins/${APP_VERSION}`;
  const expectedTag = params.expectedTag.startsWith('v')
    ? params.expectedTag
    : `v${params.expectedTag}`;
  const defaultReleaseAssetUrl = `https://github.com/${params.expectedRepo}/releases/download/${expectedTag}/claude-plugins-${expectedTag}.sigstore.json`;

  let primaryUrl = defaultReleaseAssetUrl;
  if (params.bundleUrl?.trim()) {
    const candidate = params.bundleUrl.trim();
    if (
      params.allowCustomBundleUrl ||
      isExpectedReleaseBundleUrl(candidate, params.expectedRepo, expectedTag)
    ) {
      primaryUrl = candidate;
    } else {
      throw new Error(
        `Untrusted attestation bundle URL "${candidate}" for ${params.expectedRepo} ${expectedTag}.`
      );
    }
  }

  const errors: string[] = [];

  try {
    const res = await fetchImpl(primaryUrl, {
      headers: {
        'User-Agent': userAgent,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) {
      const text = await res.text();
      const bundles = parseSigstoreBundles(text);
      if (bundles.length > 0) {
        return { source: 'release-asset', bundles };
      }
      errors.push(`Release attestation asset at ${primaryUrl} contained no bundles`);
    } else {
      errors.push(`Release attestation asset returned HTTP ${res.status} (${primaryUrl})`);
    }
  } catch (err) {
    errors.push(
      `Release attestation fetch failed (${primaryUrl}): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  // Fallback to GitHub Attestations API
  const digest = params.artifactSha256.trim().toLowerCase();
  const apiUrl = `https://api.github.com/repos/${params.expectedRepo}/attestations/sha256:${digest}`;
  const apiHeaders: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token?.trim()) {
    apiHeaders.Authorization = `Bearer ${token.trim()}`;
  }

  try {
    const apiRes = await fetchImpl(apiUrl, {
      headers: apiHeaders,
      signal: AbortSignal.timeout(20000),
    });
    if (apiRes.ok) {
      const text = await apiRes.text();
      const bundles = parseSigstoreBundles(text);
      if (bundles.length > 0) {
        return { source: 'github-api', bundles };
      }
      errors.push(`GitHub Attestations API returned no bundles (${apiUrl})`);
    } else {
      errors.push(`GitHub Attestations API returned HTTP ${apiRes.status} (${apiUrl})`);
    }
  } catch (err) {
    errors.push(
      `GitHub Attestations API request failed (${apiUrl}): ${
        err instanceof Error ? err.message : String(err)
      }`
    );
  }

  throw new Error(
    `SLSA build provenance attestation could not be retrieved for sha256:${digest}: ${errors.join(
      '; '
    )}`
  );
}

/**
 * Cryptographically verify a release artifact's SLSA Build Provenance attestation
 * using Sigstore + pinned GitHub OIDC issuer, workflow path, and source tag ref.
 * Fails closed on any missing or invalid attestation.
 */
export async function verifySlsaAttestation(
  params: VerifySlsaAttestationParams
): Promise<SlsaVerificationResult> {
  const expectedTag = params.expectedTag.startsWith('v')
    ? params.expectedTag
    : `v${params.expectedTag}`;
  const expectedWorkflowPath = params.expectedWorkflowPath || DEFAULT_RELEASE_WORKFLOW_PATH;
  const expectedTagRef = `refs/tags/${expectedTag}`;
  const expectedIdentityURI = `https://github.com/${params.expectedRepo}/${expectedWorkflowPath}@${expectedTagRef}`;

  const { source, bundles } = await fetchAttestationBundles({
    expectedRepo: params.expectedRepo,
    expectedTag,
    artifactSha256: params.artifactSha256,
    bundleUrl: params.bundleUrl,
    allowCustomBundleUrl: params.allowCustomBundleUrl,
    fetchImpl: params.fetchImpl,
    userAgent: params.userAgent,
  });

  const failures: string[] = [];
  for (const bundle of bundles) {
    try {
      await sigstoreVerify(bundle as SerializedBundle, {
        certificateIssuer: GITHUB_OIDC_ISSUER,
        certificateIdentityURI: `^${escapeRegExp(expectedIdentityURI)}$`,
        ...(params.tufCachePath ? { tufCachePath: params.tufCachePath } : {}),
      });

      const policyResult = validateSlsaStatementPolicy(bundle, {
        artifactSha256: params.artifactSha256,
        artifactName: params.artifactName,
        expectedRepo: params.expectedRepo,
        expectedWorkflowPath,
        expectedTagRef,
      });

      return {
        ...policyResult,
        source,
      };
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  }

  throw new Error(
    `SLSA build provenance verification failed for ${params.artifactName || params.artifactSha256}: ${
      failures.join(' | ') || 'no valid attestation bundle found'
    }`
  );
}
