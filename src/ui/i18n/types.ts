import type { en } from './locales/en';

export const SUPPORTED_LOCALES = [
  'en',
  'zh-CN',
  'zh-TW',
  'ja',
  'ko',
  'es',
  'fr',
  'de',
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = 'en';

export type TranslationKey = keyof typeof en;
export type Messages = Record<TranslationKey, string>;
export type TranslateParams = Record<string, string | number>;
