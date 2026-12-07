import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { App, McpUiHostContext } from '@modelcontextprotocol/ext-apps';
import { getBrowserLocale, resolveLocale } from './locale';
import { createTranslator, MESSAGES } from './messages';
import type { SupportedLocale, TranslationKey } from './types';

/**
 * Formats a template string supporting inline code literals (`code`) and
 * React node slots ({slotKey}) while preserving natural word order per locale.
 */
export function formatRich(
  template: string,
  slots?: Record<string, React.ReactNode>
): React.ReactNode {
  const parts = template.split(/(`[^`]+`|\{[a-zA-Z0-9_]+\})/g);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    if (part.startsWith('{') && part.endsWith('}')) {
      const key = part.slice(1, -1);
      if (slots && key in slots) {
        return <React.Fragment key={idx}>{slots[key]}</React.Fragment>;
      }
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function useI18n(app: App | null) {
  const [browserLocale, setBrowserLocale] = useState<SupportedLocale>(() => getBrowserLocale());
  const [hostLocale, setHostLocale] = useState<string | undefined>(() => {
    const initial = app?.getHostContext()?.locale;
    return typeof initial === 'string' && initial.trim().length > 0 ? initial : undefined;
  });

  useEffect(() => {
    if (!app) return;

    const current = app.getHostContext()?.locale;
    if (typeof current === 'string' && current.trim().length > 0) {
      setHostLocale(current);
    }

    const handleContextChanged = (ctx: McpUiHostContext) => {
      if (typeof ctx.locale === 'string' && ctx.locale.trim().length > 0) {
        setHostLocale(ctx.locale);
      }
    };

    app.addEventListener('hostcontextchanged', handleContextChanged);
    return () => {
      app.removeEventListener('hostcontextchanged', handleContextChanged);
    };
  }, [app]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleLanguageChange = () => {
      setBrowserLocale(getBrowserLocale());
    };
    window.addEventListener('languagechange', handleLanguageChange);
    return () => {
      window.removeEventListener('languagechange', handleLanguageChange);
    };
  }, []);

  const locale: SupportedLocale = useMemo(() => {
    if (hostLocale) {
      return resolveLocale({ hostLocale });
    }
    return browserLocale;
  }, [hostLocale, browserLocale]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
  }, [locale]);

  const t = useMemo(() => createTranslator(locale), [locale]);

  const tRich = useCallback(
    (key: TranslationKey, slots?: Record<string, React.ReactNode>): React.ReactNode => {
      const dict = MESSAGES[locale] ?? MESSAGES.en;
      const template = dict[key] ?? MESSAGES.en[key] ?? key;
      return formatRich(template, slots);
    },
    [locale]
  );

  return { locale, t, tRich };
}
