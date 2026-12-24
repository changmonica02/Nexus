import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const root = "src/lib/i18n/locales";
const registry = readFileSync("src/lib/i18n/registry.ts", "utf8");
const languages = [...registry.matchAll(/\{ value: "([^"]+)"/g)].map(m => m[1]);
const resources = readFileSync("src/lib/i18n/resources.ts", "utf8");
const dictionaries = new Map();
let errors = 0, missingTotal = 0;
const fail = message => { console.error(message); errors++; };
const placeholders = value => [...new Set([...value.matchAll(/\{\{([^{}]+)\}\}/g)].map(m => m[1]))].sort().join("|");
for (const language of languages) {
  const dict = new Map();
  dictionaries.set(language, dict);
  for (const file of readdirSync(join(root, language)).filter(f => f.endsWith(".json"))) {
    if (!resources.includes(`"./locales/${language}/${file}"`)) fail(`Unregistered resource: ${language}/${file}`);
    const data = JSON.parse(readFileSync(join(root, language, file), "utf8"));
    for (const [key, value] of Object.entries(data)) {
      if (dict.has(key)) fail(`Duplicate key: ${language}/${key}`);
      if (typeof value !== "string") { fail(`Invalid value: ${language}/${key}`); continue; }
      dict.set(key, value);
    }
  }
}
const base = dictionaries.get("en");
for (const [language, dict] of dictionaries) {
  const missing = [...base.keys()].filter(key => !dict.has(key));
  missingTotal += missing.length;
  console.log(`${language}: ${base.size - missing.length}/${base.size} (${((base.size-missing.length)/base.size*100).toFixed(1)}%), missing ${missing.length}`);
  if (process.argv.includes("--details")) for (const key of missing) console.log(`  missing: ${key}`);
  for (const [key, value] of dict) {
    if (!base.has(key)) fail(`Unknown key: ${language}/${key}`);
    else if (placeholders(value) !== placeholders(base.get(key))) fail(`Parameter mismatch: ${language}/${key}`);
  }
}
if (process.argv.includes("--strict") && missingTotal) fail(`Missing translations: ${missingTotal}`);
if (process.argv.includes("--unused")) {
  const sources = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, {withFileTypes:true})) {
      const path = join(dir, entry.name);
      if (entry.isDirectory() && path !== "src/lib/i18n") walk(path);
      else if (entry.isFile() && /\.[jt]sx?$/.test(path)) sources.push(readFileSync(path,"utf8"));
    }
  }
  walk("src");
  const corpus = sources.join("\n");
  for (const key of base.keys()) if (!corpus.includes(key)) console.log(`Review possible unused key: ${key}`);
  console.log("Candidates only: dynamic keys require manual review.");
}
process.exitCode = errors ? 1 : 0;
