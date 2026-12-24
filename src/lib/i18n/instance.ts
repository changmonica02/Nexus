import { createInstance } from "i18next";
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from "./registry";
import { DICTIONARIES } from "./resources";

// Bundled resources initialize synchronously; no network backend or language detector.
// Callers pass their own language, avoiding shared mutable locale during SSR.
export const i18n = createInstance();
void i18n.init({
  resources: Object.fromEntries(Object.entries(DICTIONARIES).map(([language, translation]) => [language, { translation }])),
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: SUPPORTED_LANGUAGES.map(entry => entry.value),
  load: "currentOnly",
  initAsync: false,
  keySeparator: false,
  nsSeparator: false,
  returnNull: false,
  returnEmptyString: true,
  interpolation: { escapeValue: false, skipOnVariables: true },
});
