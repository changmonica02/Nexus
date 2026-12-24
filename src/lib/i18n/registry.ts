/** Supported interface languages. Study content and currency selection are independent. */
export const LANGUAGE_REGISTRY = [
  { value: "en", label: "English", locale: "en", direction: "ltr", aliases: ["en"] },
  { value: "zh-TW", label: "繁體中文", locale: "zh-TW", direction: "ltr", aliases: ["zh"] },
  { value: "ja", label: "日本語", locale: "ja-JP", direction: "ltr", aliases: ["ja"] },
  { value: "ko", label: "한국어", locale: "ko-KR", direction: "ltr", aliases: ["ko"] },
  { value: "es", label: "Español", locale: "es", direction: "ltr", aliases: ["es"] },
] as const;

export type Language = (typeof LANGUAGE_REGISTRY)[number]["value"];
export const DEFAULT_LANGUAGE: Language = "en";
export const SUPPORTED_LANGUAGES = LANGUAGE_REGISTRY.map(({ value, label }) => ({ value, label }));

export function isLanguage(value: unknown): value is Language {
  return LANGUAGE_REGISTRY.some(entry => entry.value === value);
}

export function resolveLanguage(value: unknown): Language {
  if (isLanguage(value)) return value;
  if (typeof value !== "string") return DEFAULT_LANGUAGE;
  const normalized = value.trim().replace(/_/g, "-").toLowerCase();
  const base = normalized.split("-")[0];
  return LANGUAGE_REGISTRY.find(entry => entry.value.toLowerCase() === normalized ||
    (entry.aliases as readonly string[]).includes(base))?.value ?? DEFAULT_LANGUAGE;
}

export function getLanguageDefinition(language: Language) {
  return LANGUAGE_REGISTRY.find(entry => entry.value === language) ?? LANGUAGE_REGISTRY[0];
}

export function detectDefaultLanguage(): Language {
  if (typeof navigator === "undefined") return DEFAULT_LANGUAGE;
  for (const candidate of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const base = candidate?.toLowerCase().split("-")[0];
    if (LANGUAGE_REGISTRY.some(entry => (entry.aliases as readonly string[]).includes(base))) return resolveLanguage(candidate);
  }
  return DEFAULT_LANGUAGE;
}
