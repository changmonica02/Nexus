import {validateMorphemeSenseFields} from './morphemeContract';
import {mergeCoreConcepts} from './coreConcept';
import type { EntrySnapshot } from "./entrySnapshot";
import type { DictionaryReview } from "./revisionLifecycle";
import {
  draftsFromBundle,
  validateDictionaryDraft,
  type DictionaryDraftInput,
} from "./draftPipeline";
import { contentSections } from "./contentSections";

export interface ExchangeScope {
  kinds: string[];
  statuses: string[];
  query: string;
  pending_only?: boolean;
}
export interface ExchangeRecord {
  snapshot: EntrySnapshot;
  entry_id?: string;
  import_candidate?: DictionaryDraftInput;
  import_reviews?: {id:string;entry_id:string;revision:number;version:string;item:import("./importReview").ImportItem}[];
  reviews: DictionaryReview[];
  version: string | null;
}
export const exchangeFormat = "nexus-dictionary-exchange";
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function keys(
  v: unknown,
  allowed: string[],
  where: string,
): asserts v is Record<string, unknown> {
  if (!object(v)) throw Error(`${where}: expected object`);
  for (const k of Object.keys(v))
    if (!allowed.includes(k)) throw Error(`${where}: unsupported field ${k}`);
}
const rowFields: Record<string, string[]> = {
  senses: ["part_of_speech", "gloss_zh_tw", "semantic_domain", "semantic_subdomain", "variants"],
  relations: ["sense_id", "target_entry_id", "target_sense_id"],
  etymologies: ["sense_id", "body", "data_source"],
  learning_notes: ["sense_id", "kind", "body"],
  pronunciations: ["sense_id", "ipa", "sort_order"],
  examples: ["sense_id", "body", "sort_order", "translation_zh_tw", "derivation_id"],
  derivations: ["sense_id", "gloss_zh_tw", "sort_order"],
  public_notes: ["body"],
};
// Reject retired keys throughout imported records, including opaque Review payloads.
function rejectRetiredHints(value:unknown):void {
  if(Array.isArray(value)){for(const child of value)rejectRetiredHints(child);return;}
  if(value!==null&&typeof value==='object'){
    for(const [key,child] of Object.entries(value)){
      if(['lexical_annotations','dictionary_lexical_annotations','relation_hints','annotations'].includes(key))throw Error(`unsupported field ${key}`);
      rejectRetiredHints(child);
    }
  }
}
export function draftFromExchange(
  record: ExchangeRecord,
  row = 1,
): DictionaryDraftInput {
  rejectRetiredHints(record);
  keys(record, ["snapshot", "reviews", "version", "entry_id", "import_reviews", "import_candidate"], "record");
  if (
    record.version !== null &&
    (typeof record.version !== "string" ||
      !/^[0-9a-f]{32}$/.test(record.version))
  )
    throw Error("Invalid version stamp");
  if (!Array.isArray(record.reviews))
    throw Error("Missing active Review information");
  if (record.import_candidate !== undefined || record.import_reviews?.length)
    throw Error("Pending import candidates are not supported by V3");
  if (!record.snapshot)
    throw Error("V3 requires an entry snapshot");
  if (record.entry_id && record.entry_id !== record.snapshot.detail.entry.id)
    throw Error("Record identity mismatch");
  const snapshot = record.snapshot;
  keys(
    snapshot,
    ["detail", "metadata"],
    "snapshot",
  );
  keys(snapshot.detail, ["entry", ...Object.keys(rowFields)], "detail");
  const entry = snapshot.detail.entry;
  keys(
    entry,
    [
      "id",
      "kind",
      "headword",
      "word_segments",
      "morpheme_profile",
      "status",
      "published_at",
      "revision",
      "updated_at",
    ],
    "entry",
  );
  for (const key of [
    "id",
    "kind",
    "headword",
    "status",
    "published_at",
    "revision",
    "updated_at",
  ])
    if (!Object.hasOwn(entry, key)) throw Error(`Missing entry.${key}`);
  if (
    typeof entry.id !== "string" ||
    typeof entry.headword !== "string" ||
    !entry.headword.trim() ||
    typeof entry.updated_at !== "string" ||
    (entry.published_at !== null && typeof entry.published_at !== "string")
  )
    throw Error("Invalid Entry scalar types");
  if (
    !["draft", "published"].includes(String(entry.status)) ||
    !Number.isSafeInteger(entry.revision) ||
    Number(entry.revision) < 0
  )
    throw Error("Invalid entry version/status");
  const bundle: Record<string, Record<string, unknown>[]> = {
    dictionary_entries: [entry],
  };
  for (const [section, fields] of Object.entries(rowFields)) {
    const values = snapshot.detail[section as keyof typeof snapshot.detail];
    // Derivations and public notes only belong to Word. Their absence on a
    // Prefix/Root/Suffix snapshot is the current schema, not v1 compatibility.
    if(entry.kind!=='word'&&['derivations','public_notes'].includes(section)&&values===undefined){
      bundle[section==='derivations'?'dictionary_sense_derivations':'dictionary_public_notes']=[];
      continue;
    }
    if (!Array.isArray(values)) throw Error(`Missing array ${section}`);
    bundle[section==='derivations'?'dictionary_sense_derivations':"dictionary_" + section] = values.map(
      (r: Record<string, unknown>) => {
        keys(
          r,
          ["id", "entry_id", "revision", "updated_at", ...fields],
          section,
        );
        for (const field of [
          "id",
          "entry_id",
          "revision",
          "updated_at",
          ...fields.filter(f=>!["semantic_domain","semantic_subdomain","variants","translation_zh_tw","derivation_id"].includes(f)),
        ])
          if (!Object.hasOwn(r, field))
            throw Error(`${section}: missing ${field}`);
        if (
          typeof r.id !== "string" ||
          typeof r.entry_id !== "string" ||
          typeof r.updated_at !== "string"
        )
          throw Error(`${section}: invalid identity/timestamp types`);
        for (const field of fields) {
          const value = r[field];
          if(["semantic_domain","semantic_subdomain","variants"].includes(field))continue;
           if(["translation_zh_tw","derivation_id"].includes(field)&&(value===undefined||value===null))continue;
          if (field === "sort_order") {
            if (!Number.isSafeInteger(value) || Number(value) < 0)
              throw Error(`${section}: invalid sort_order`);
          } else if (
            value === null &&
            ["sense_id", "part_of_speech"].includes(field)
          )
            continue;
          else if (typeof value !== "string")
            throw Error(`${section}: ${field} must be text`);
        }
        for (const field of fields.filter((f) =>
          ["body", "form", "ipa", "gloss_zh_tw"].includes(f),
        ))
          if (!(section === "examples" && field === "body" && typeof r.body === "string" && typeof r.translation_zh_tw === "string" && r.translation_zh_tw.trim()) &&
              !(section === "senses" && field === "gloss_zh_tw" && r.part_of_speech === null && entry.kind !== "word") && (typeof r[field] !== "string" || !String(r[field]).trim()))
            throw Error(`${section}: invalid ${field}`);
        if (
          section === "learning_notes" &&
          !["core_concept", "learning_decomposition", "mnemonic_scenario"].includes(
            String(r.kind),
          )
        )
          throw Error("Invalid learning note kind");
        if(section==="senses"){const issue=validateMorphemeSenseFields(r);if(issue)throw Error(issue);}
        if (section === "etymologies" && entry.kind !== "word" && r.data_source !== "")
          throw Error("V3 exchange contains retired morpheme source values");
        if (r.entry_id !== entry.id)
          throw Error(`${section}: foreign entry ownership`);
        if (!Number.isSafeInteger(r.revision) || Number(r.revision) < 0)
          throw Error(`${section}: invalid revision`);
        return r;
      },
    );
  }
  if (snapshot.metadata !== null) {
    keys(
      snapshot.metadata,
      ["entry_id", "published_entry_id", "origin_ids", "component_order"],
      "metadata",
    );
    if (
      snapshot.metadata.entry_id !== entry.id ||
      !Array.isArray(snapshot.metadata.component_order) ||
      snapshot.metadata.component_order.some(
        (id) => !snapshot.detail.relations.some((r) => r.id === id),
      ) ||
      new Set(snapshot.metadata.component_order).size !==
        snapshot.metadata.component_order.length
    )
      throw Error("Invalid composition order");
  }
  const draft = draftsFromBundle(
    bundle,
  )[0];
  draft.learning_notes=mergeCoreConcepts(draft.learning_notes);
  draft.row = row;
  if (snapshot.metadata)
    draft.component_order = [...snapshot.metadata.component_order];
  if (record.version === null) {
    if (
      snapshot.metadata &&
      (snapshot.metadata.published_entry_id !== null ||
        !object(snapshot.metadata.origin_ids) ||
        Object.keys(snapshot.metadata.origin_ids).length)
    )
      throw Error("New entry provenance must be empty");
    delete draft.revision;
    for (const section of contentSections)
      for (const r of draft[section] ?? []) delete r.revision;
    if (record.reviews.length)
      throw Error("New entries cannot restore active Review records");
  }
  return draft;
}
/** V3 uses the existing snapshot payload and explicit destructive intent.
 * Parsing does not authorize or execute any write. */
export const exchangeV3Collections = [
  "senses", "relations", "etymologies", "learning_notes", "examples",
  "pronunciations", "derivations", "public_notes", "word_segments", "component_order",
] as const;
export type ExchangeV3Collection = typeof exchangeV3Collections[number];
export interface ExchangeV3Review { marked: boolean; issue_types: number[]; note: string; revision: string|null; }
export type ExchangeV3Record = (
  | (Omit<ExchangeRecord, "entry_id" | "reviews" | "import_reviews" | "import_candidate"> & { entry_id: string; operation: "create" | "update"; replace_collections?: ExchangeV3Collection[] })
  | { operation: "delete"; entry_id: string; version: string }) & {review: ExchangeV3Review};
export interface ExchangeV3Scope { kinds: string[]; query: string; }
export interface ExchangeV3Document {
  format: typeof exchangeFormat;
  exported_at: string;
  scope: ExchangeV3Scope;
  schema_version: 3;
  records: ExchangeV3Record[];
}
const exchangeUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseExchangeV3(raw: string): ExchangeV3Document {
  const doc: unknown = JSON.parse(raw.replace(/^\uFEFF/, ""));
  keys(doc, ["format", "schema_version", "exported_at", "scope", "records"], "exchange");
  if (doc.format !== exchangeFormat || doc.schema_version !== 3)
    throw Error("Unsupported dictionary exchange schema version");
  if (!Array.isArray(doc.records) || doc.records.length > 50000)
    throw Error("Expected at most 50,000 records");
  // Validate the sole supported exchange envelope.
  if (typeof doc.exported_at !== "string" || !Number.isFinite(Date.parse(doc.exported_at))) throw Error("Invalid exported_at");
  keys(doc.scope, ["kinds", "query"], "V3 scope");
  if (!Array.isArray(doc.scope.kinds) || doc.scope.kinds.some(k => !["word","prefix","root","suffix"].includes(k)) || typeof doc.scope.query !== "string") throw Error("Invalid V3 scope");
  const base = {format: exchangeFormat, exported_at: doc.exported_at, scope: doc.scope as unknown as ExchangeV3Scope} as const;
  const seen = new Set<string>();
  const records: ExchangeV3Record[] = doc.records.map((value, index) => {
    if (!object(value)) throw Error("Invalid V3 record");
    const operation = value.operation;
    if (operation !== "create" && operation !== "update" && operation !== "delete")
      throw Error("Invalid V3 operation");
    const id = value.entry_id;
    if (typeof id !== "string" || !exchangeUuid.test(id) || seen.has(id.toLowerCase()))
      throw Error("Invalid or duplicate V3 entry identity");
    seen.add(id.toLowerCase());
    const review = value.review;
    keys(review, ["marked","issue_types","note","revision"], "V3 review");
    if(typeof review.marked!=="boolean" || !Array.isArray(review.issue_types) || review.issue_types.some(n=>typeof n!=='number'||!Number.isInteger(n)||n<1||n>8) || new Set(review.issue_types).size!==review.issue_types.length || typeof review.note!=="string" || review.note.length>4000 || (review.marked ? !review.issue_types.length||typeof review.revision!=="string"||!exchangeUuid.test(review.revision) : review.issue_types.length!==0||review.note!==""||review.revision!==null)) throw Error("Invalid V3 review");
    const validatedReview=review as unknown as ExchangeV3Review;
    if (operation === "delete") {
      keys(value, ["operation", "entry_id", "version","review"], "V3 delete");
      if (typeof value.version !== "string" || !/^[0-9a-f]{32}$/.test(value.version))
        throw Error("V3 delete requires an existing version");
      return {operation, entry_id: id, version: value.version, review:validatedReview};
    }
    const {operation: _operation, replace_collections, review: _review, ...payload} = value;
    if (operation === "create" ? payload.version !== null :
        typeof payload.version !== "string" || !/^[0-9a-f]{32}$/.test(payload.version))
      throw Error("V3 operation/version mismatch");
    if (replace_collections !== undefined &&
        (!Array.isArray(replace_collections) ||
         replace_collections.some(s => !exchangeV3Collections.includes(s as ExchangeV3Collection)) ||
         new Set(replace_collections).size !== replace_collections.length))
      throw Error("Invalid V3 replacement collections");
    if (operation === "create" && replace_collections !== undefined)
      throw Error("V3 create cannot replace existing collections");
    keys(payload, ["entry_id", "version", "snapshot"], "V3 record");
    if (!object(payload.snapshot)) throw Error("V3 create/update requires a snapshot");
    const record = payload as unknown as Omit<ExchangeRecord, "reviews" | "import_reviews" | "import_candidate"> & {entry_id:string};
    const draft = draftFromExchange({...record, reviews: []}, index + 1);
    const errors = validateDictionaryDraft([draft]);
    if (errors.length) throw Error(errors.map(e => e.field + ": " + e.error).join("\n"));
    if (draft.entry_id !== id) throw Error("V3 record identity mismatch");
    for (const section of (replace_collections ?? []) as ExchangeV3Collection[]) {
      if (section === "word_segments" && draft.word_segments === null) continue;
      if (!Array.isArray(draft[section])) throw Error("V3 replacement requires an explicit array: " + section);
    }
    return {...record, operation, review:validatedReview, ...(replace_collections === undefined ? {} :
      {replace_collections: replace_collections as ExchangeV3Collection[]})};
  });
  return {...base, schema_version: 3, records};
}
/** Strict V3 parser for the new workflow. */
export function parseVersionedExchange(raw: string): ExchangeV3Document {
  return parseExchangeV3(raw);
}
