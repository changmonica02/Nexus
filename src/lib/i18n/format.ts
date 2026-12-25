import { getLanguageDefinition, type Language } from "./registry";

/** Format presentation only; never change stored values, currency or time zone. */
export function formatNumber(language: Language, value: number, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(getLanguageDefinition(language).locale, options).format(value);
}

export function formatDate(language: Language, value: Date | number, options?: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(getLanguageDefinition(language).locale, options).format(value);
}

export function formatCurrency(language: Language, value: number, currency: string, options?: Omit<Intl.NumberFormatOptions, "style" | "currency">): string {
  return formatNumber(language, value, { ...options, style: "currency", currency });
}
