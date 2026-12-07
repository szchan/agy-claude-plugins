import { formatMessage } from './locale';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { ja } from './locales/ja';
import { ko } from './locales/ko';
import { zhCN } from './locales/zh-CN';
import { zhTW } from './locales/zh-TW';
import type { Messages, SupportedLocale, TranslateParams, TranslationKey } from './types';

export const MESSAGES: Record<SupportedLocale, Messages> = {
  en,
  'zh-CN': zhCN,
  'zh-TW': zhTW,
  ja,
  ko,
  es,
  fr,
  de,
};

export function createTranslator(locale: SupportedLocale) {
  const dict = MESSAGES[locale] ?? MESSAGES.en;
  return (key: TranslationKey, params?: TranslateParams): string => {
    const template = dict[key] ?? MESSAGES.en[key] ?? key;
    return formatMessage(template, params);
  };
}
