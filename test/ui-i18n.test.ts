import { describe, expect, it } from 'vitest';
import { formatMessage, matchLocale, resolveLocale } from '../src/ui/i18n/locale.js';
import { createTranslator, MESSAGES } from '../src/ui/i18n/messages.js';
import { DEFAULT_LOCALE, SUPPORTED_LOCALES, type TranslationKey } from '../src/ui/i18n/types.js';

function extractPlaceholders(text: string): string[] {
  return Array.from(text.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (m) => m[1]).sort();
}

function extractBacktickLiterals(text: string): string[] {
  return Array.from(text.matchAll(/`([^`]+)`/g), (m) => m[1]).sort();
}

describe('UI i18n locale matching and resolution', () => {
  it('matches all 8 supported locales including regional and script variants', () => {
    expect(matchLocale('en')).toBe('en');
    expect(matchLocale('en-US')).toBe('en');
    expect(matchLocale('en_GB')).toBe('en');

    expect(matchLocale('zh')).toBe('zh-CN');
    expect(matchLocale('zh-CN')).toBe('zh-CN');
    expect(matchLocale('zh_CN')).toBe('zh-CN');
    expect(matchLocale('zh-SG')).toBe('zh-CN');
    expect(matchLocale('zh-Hans')).toBe('zh-CN');
    expect(matchLocale('zh-Hans-TW')).toBe('zh-CN');

    expect(matchLocale('zh-TW')).toBe('zh-TW');
    expect(matchLocale('zh-HK')).toBe('zh-TW');
    expect(matchLocale('zh-MO')).toBe('zh-TW');
    expect(matchLocale('zh_HK')).toBe('zh-TW');
    expect(matchLocale('zh-Hant')).toBe('zh-TW');
    expect(matchLocale('zh-Hant-CN')).toBe('zh-TW');

    expect(matchLocale('ja')).toBe('ja');
    expect(matchLocale('ja-JP')).toBe('ja');

    expect(matchLocale('ko')).toBe('ko');
    expect(matchLocale('ko-KR')).toBe('ko');

    expect(matchLocale('es')).toBe('es');
    expect(matchLocale('es-MX')).toBe('es');

    expect(matchLocale('fr')).toBe('fr');
    expect(matchLocale('fr-CA')).toBe('fr');

    expect(matchLocale('de')).toBe('de');
    expect(matchLocale('de-AT')).toBe('de');
  });

  it('handles whitespace, casing, and unsupported or empty locales', () => {
    expect(matchLocale('  ZH_hant_hk  ')).toBe('zh-TW');
    expect(matchLocale('JA-jp')).toBe('ja');

    expect(matchLocale(null)).toBeNull();
    expect(matchLocale(undefined)).toBeNull();
    expect(matchLocale('')).toBeNull();
    expect(matchLocale('   ')).toBeNull();
    expect(matchLocale('pt-BR')).toBeNull();
    expect(matchLocale('ru-RU')).toBeNull();
    expect(matchLocale('it')).toBeNull();
  });

  it('prioritizes hostLocale and falls back to en if hostLocale is unsupported', () => {
    expect(
      resolveLocale({
        hostLocale: 'ja-JP',
        navigatorLanguages: ['zh-CN', 'en-US'],
        navigatorLanguage: 'zh-CN',
      })
    ).toBe('ja');

    // Unsupported host locale must fall back directly to English, not browser language
    expect(
      resolveLocale({
        hostLocale: 'pt-BR',
        navigatorLanguages: ['zh-CN'],
        navigatorLanguage: 'zh-CN',
      })
    ).toBe(DEFAULT_LOCALE);
  });

  it('falls back to navigator.languages then navigator.language then en when hostLocale is absent', () => {
    expect(
      resolveLocale({
        hostLocale: undefined,
        navigatorLanguages: ['pt-BR', 'zh-Hant-HK', 'en-US'],
        navigatorLanguage: 'en-US',
      })
    ).toBe('zh-TW');

    expect(
      resolveLocale({
        hostLocale: '   ',
        navigatorLanguages: [],
        navigatorLanguage: 'ko-KR',
      })
    ).toBe('ko');

    expect(
      resolveLocale({
        hostLocale: null,
        navigatorLanguages: ['ru', 'ar'],
        navigatorLanguage: 'it-IT',
      })
    ).toBe('en');
  });
});

describe('UI i18n translation dictionaries and formatter', () => {
  const enKeys = Object.keys(MESSAGES.en) as TranslationKey[];

  it('provides complete, non-empty translations with matching placeholders and code literals across all locales', () => {
    for (const locale of SUPPORTED_LOCALES) {
      const dict = MESSAGES[locale];
      const keys = Object.keys(dict) as TranslationKey[];
      expect(keys.sort(), `Key set mismatch for locale ${locale}`).toEqual([...enKeys].sort());

      for (const key of enKeys) {
        const value = dict[key];
        expect(typeof value).toBe('string');
        expect(value.trim().length, `Empty translation for ${locale}:${key}`).toBeGreaterThan(0);

        expect(
          extractPlaceholders(value),
          `Placeholder mismatch for ${locale}:${key}`
        ).toEqual(extractPlaceholders(MESSAGES.en[key]));

        expect(
          extractBacktickLiterals(value),
          `Backtick literal mismatch for ${locale}:${key}`
        ).toEqual(extractBacktickLiterals(MESSAGES.en[key]));
      }
    }
  });

  it('interpolates parameters and preserves unknown tokens safely', () => {
    expect(formatMessage('Show more ({shown} of {total})', { shown: 60, total: 120 })).toBe(
      'Show more (60 of 120)'
    );
    expect(formatMessage('Hello {name} {missing}', { name: 'Ada' })).toBe('Hello Ada {missing}');

    const tZh = createTranslator('zh-CN');
    expect(tZh('action.showMore', { shown: 60, total: 120 })).toBe('显示更多（已显示 60 / 共 120）');

    const tFallback = createTranslator('xx' as never);
    expect(tFallback('action.refresh')).toBe('Refresh');
  });
});
