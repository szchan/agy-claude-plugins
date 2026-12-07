export declare const ALLOWED_PLUGIN_JSON_KEYS: readonly string[];
export declare const RUNTIME_ITEMS: readonly string[];
export declare const FORBIDDEN_BUNDLE_ITEMS: readonly string[];

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
  build: string | null;
  isPrerelease: boolean;
}

export interface Sha256Entry {
  name: string;
  sha256: string;
}

export interface ReleaseManifest {
  schemaVersion: 1;
  name: 'claude-plugins';
  version: string;
  tag: string;
  publishedAt: string;
  minNodeVersion: string;
  releaseUrl: string;
  notes: string;
  asset: {
    name: string;
    url: string;
    sha256: string;
    size: number;
  };
  attestation: {
    name: string;
    url: string;
  };
}

export interface VerifyBundleOptions {
  expectedVersion?: string;
  skipExecBitCheck?: boolean;
}

export interface VerifyBundleResult {
  ok: boolean;
  errors: string[];
}

export function parseSemver(version: string): ParsedSemver | null;
export function bumpSemver(current: string, target: string): string;
export function parseRepoSlug(repoField: unknown): string;
export function parseMinNodeVersion(enginesNode: unknown): string;
export function extractChangelogSection(markdown: string, version: string): string | null;
export function computeSha256File(filePath: string): string;
export function formatSha256Sums(entries: Sha256Entry[]): string;
export function buildReleaseManifest(input: {
  version: string;
  repo: string;
  assetName: string;
  sha256: string;
  size: number;
  publishedAt?: string;
  minNodeVersion?: string;
  notes?: string;
}): ReleaseManifest;
export function verifyBundleDir(
  bundleDir: string,
  options?: VerifyBundleOptions
): VerifyBundleResult;
