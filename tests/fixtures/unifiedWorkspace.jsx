import catalogFixture from './catalogFixture.cjs';
import React from "react";
import { createRoot } from "react-dom/client";
import WorkspaceRoot from "../../src/components/WorkspaceRoot";
import DictionaryAdmin from "../../src/features/dictionary/DictionaryAdmin";
import ConfirmDialogHost from "../../src/components/ConfirmDialog";
import { IndexedDBAdapter } from "../../src/infrastructure/storage/IndexedDBAdapter";
const owner = "00000000-0000-4000-8000-000000000001";
const session = { user: { id: owner, email: "test@example.invalid" } };
const entries = Array.from({ length: 241 }, (_, i) => ({
  id: String(i).padStart(4, "0"),
  headword: "entry " + String(i).padStart(4, "0"),
  kind: i % 2 ? "word" : "root",
  status: i % 3 ? "published" : "draft",
  work_status: ["red", "yellow", "green"][i % 3],
  pending_count: i % 3 === 0 ? 1 : 0,
}));
window.rpcCalls = [];
window.authListeners = new Set();
window.refreshAuth = () => {
  for (const listener of window.authListeners) listener('TOKEN_REFRESHED', session);
};
window.dictionaryClient = {
  from: table => {
    if (table !== 'nexus_private_records') throw new Error('Unexpected test table');
    const query = {
      select: () => query, eq: () => query, abortSignal: () => query,
      maybeSingle: async () => ({data: {revision: 1, items: [{
        id: 'fixture-record', title: '測試資料' + 'VeryLongTitle'.repeat(12),
        content_json: {fields: [{id: 'fixture-field', label: '示例欄位', value: 'ExampleValue'.repeat(15)}, {id: 'fixture-short', label: '短欄位', value: 'Example'}]},
      }]}}),
    };
    return query;
  },
  auth: {
    signOut: async()=>{window.signOutCalls=(window.signOutCalls||0)+1;for(const listener of window.authListeners)listener('SIGNED_OUT',null);return{error:null};},
    getSession: async () => ({ data: { session } }),
    getUser: async () => ({ data: { user: session.user } }),
    onAuthStateChange: listener => {
      window.authListeners.add(listener);
      return { data: { subscription: { unsubscribe() { window.authListeners.delete(listener); } } } };
    },
  },
  rpc: async (name, args = {}) => {
    if(name==='search_dictionary_catalog'){window.rpcCalls.push({name,args});return catalogFixture(entries,args);}
    window.rpcCalls.push({ name, args });
    if (name === "dictionary_admin_first_senses") return {data:[]};
    if (name === "is_ordo_admin") return { data: true };
    if (name === "list_dictionary_admin_work") {
      const scoped = entries.filter(
        (e) =>
          (!args.kind_filters.length || args.kind_filters.includes(e.kind)) &&
          e.headword.includes(args.query_text),
      );
      const stats = Object.fromEntries(
        ["red", "yellow", "green"].map((c) => [
          c,
          scoped.filter((e) => e.work_status === c).length,
        ]),
      );
      const rows = scoped.filter(
        (e) => !args.work_filter || e.work_status === args.work_filter,
      );
      return {
        data: {
          items: rows.slice(
            args.page_number * 100,
            (args.page_number + 1) * 100,
          ),
          total: rows.length,
          stats,
        },
      };
    }
    if (name === "preview_dictionary_bulk_publish")
      return {
        data: {
          signature: "test",
          total: 0,
          ready: 0,
          published_total: 0,
          remaining: 0,
          blocked: 0,
          invalid: 0,
          batch_size: 25,
          issues: [],
        },
      };
    return {
      error: { code: "PGRST202", message: "Could not find the function" },
    };
  },
};
const storage = new IndexedDBAdapter();
await storage.init();
storage.setWorkspaceOwner(owner);
if (!(await storage.listPages()).length) {
  await storage.setLanguagePreference("zh-TW");
  for (const kind of [
    "counter",
    "draw",
    "study_set",
    "quick_note",
    "todo",
  ]) {
    const page = await storage.createPage({
      kind,
      title: "Sample " + kind,
      format: "flow",
    });
    if (kind === "study_set") {
      const repository = storage.getStudyRepository();
      await repository.ensureDeck(page);
      await repository.addCards(page.id, [
        {
          front: "hello",
          back: "你好",
          dictionary_entry_id: "00000000-0000-4000-8000-000000000099",
        },
      ]);
      const now = Date.now();
      const { session, snapshot } = await repository.openScheduledSession(page.id, now);
      await repository.rateSession({
        sessionId: session.id,
        cardId: snapshot.cards[0].id,
        revision: session.revision,
        contentRevision: snapshot.cards[0].content_revision,
        expectedHead: snapshot.states[0].head,
        rating: 3,
        actionId: "fixture-review",
        now,
      });
    }
    if(kind==='todo')await storage.savePage({...page,due_date:Date.now(),completed:false});
  }
  for(const title of ['Trash restore','Trash permanent']){const p=await storage.createPage({kind:'counter',title,format:'flow'});await storage.deletePage(p.id);}
}
window.fixtureStorage = storage;
const originalSave = IndexedDBAdapter.prototype.savePage;
window.saveBehavior = 'normal';
window.saveAttempts = [];
IndexedDBAdapter.prototype.savePage = async function(page) {
  window.saveAttempts.push(page.title);
  if (window.saveBehavior === 'hold') await new Promise(resolve => { window.releaseSave = resolve; });
  if (window.saveBehavior === 'fail') throw new Error('Synthetic disk failure');
  return originalSave.call(this, page);
};
createRoot(document.getElementById("root")).render(
  <>
    <WorkspaceRoot>
      <DictionaryAdmin />
    </WorkspaceRoot>
    <ConfirmDialogHost />
  </>,
);
