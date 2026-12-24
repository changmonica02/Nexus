import { DEFAULT_LANGUAGE, isLanguage, type Language } from "./i18n/registry";
export { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, LANGUAGE_REGISTRY, detectDefaultLanguage, isLanguage, resolveLanguage, getLanguageDefinition } from "./i18n/registry";
export type { Language } from "./i18n/registry";

import { i18n } from "./i18n/instance";

export function translate(language: Language, key: string, params?: Record<string, string | number>): string {
  // Keep literal legacy interpolation (including missing placeholders and option-like parameter names).
  const template = i18n.t(key, { lng: isLanguage(language) ? language : DEFAULT_LANGUAGE, skipInterpolation: true, defaultValue: key });
  if (!params) return template;
  return Object.keys(params).reduce((acc, paramKey) => acc.split(`{{${paramKey}}}`).join(String(params[paramKey])), template);
}



