import { DEFAULT_LANGUAGE, type Language } from "./i18n/registry";
export { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES, LANGUAGE_REGISTRY, detectDefaultLanguage, isLanguage, resolveLanguage, getLanguageDefinition } from "./i18n/registry";
export type { Language } from "./i18n/registry";

import { DICTIONARIES } from "./i18n/resources";

export function translate(language: Language, key: string, params?: Record<string, string | number>): string {
  const dict = DICTIONARIES[language] || DICTIONARIES[DEFAULT_LANGUAGE];
  const template = dict[key] ?? DICTIONARIES[DEFAULT_LANGUAGE][key] ?? key;
  if (!params) return template;
  return Object.keys(params).reduce((acc, paramKey) => acc.split(`{{${paramKey}}}`).join(String(params[paramKey])), template);
}



