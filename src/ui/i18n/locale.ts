import { DEFAULT_LOCALE, type SupportedLocale, type TranslateParams } from './types';

/**
 * Matches a BCP 47 locale tag (e.g. "zh-Hant-HK", "en_US", "ja-JP") to one of
 * the UI's supported locales, or returns null if unsupported.
 */
export function matchLocale(tag?: string | null): SupportedLocale | null {
  if (typeof tag !== 'string') return null;
  const trimmed = tag.trim();
  if (!trimmed) return null;

  const parts = trimmed
    .replace(/_/g, '-')
    .toLowerCase()
    .split('-')
    .filter(Boolean);

  if (parts.length === 0) return null;

  const lang = parts[0];
  const subtags = parts.slice(1);

  if (lang === 'zh') {
    // Check script subtags first (e.g. zh-Hant-CN -> zh-TW, zh-Hans-TW -> zh-CN)
    if (subtags.includes('hant')) return 'zh-TW';
    if (subtags.includes('hans')) return 'zh-CN';
    // Then check region subtags
    if (subtags.some((s) => s === 'tw' || s === 'hk' || s === 'mo')) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }

  switch (lang) {
    case 'en':
      return 'en';
    case 'ja':
      return 'ja';
    case 'ko':
      return 'ko';
    case 'es':
      return 'es';
    case 'fr':
      return 'fr';
    case 'de':
      return 'de';
    default:
      return null;
  }
}

export interface ResolveLocaleInput {
  hostLocale?: string | null;
  navigatorLanguages?: readonly string[] | null;
  navigatorLanguage?: string | null;
}

/**
 * Resolves the active UI locale.
 *
 * When the host explicitly provides a non-empty locale, it takes strict
 * precedence and falls back directly to English if unsupported (rather than
 * leaking into browser languages). Otherwise, navigator.languages and
 * navigator.language are checked in order before falling back to English.
 */
export function resolveLocale(input: ResolveLocaleInput): SupportedLocale {
  if (typeof input.hostLocale === 'string' && input.hostLocale.trim().length > 0) {
    return matchLocale(input.hostLocale) ?? DEFAULT_LOCALE;
  }

  if (Array.isArray(input.navigatorLanguages)) {
    for (const candidate of input.navigatorLanguages) {
      const matched = matchLocale(candidate);
      if (matched) return matched;
    }
  }

  const fallbackMatch = matchLocale(input.navigatorLanguage);
  if (fallbackMatch) return fallbackMatch;

  return DEFAULT_LOCALE;
}

export function getBrowserLocale(): SupportedLocale {
  const nav = typeof globalThis !== 'undefined' ? globalThis.navigator : undefined;
  return resolveLocale({
    navigatorLanguages: nav?.languages,
    navigatorLanguage: nav?.language,
  });
}

export function formatMessage(template: string, params?: TranslateParams): string {
  if (!params) return template;
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key: string) => {
    const value = params[key];
    return value !== undefined ? String(value) : full;
  });
}
