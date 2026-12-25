const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('legacy review write RPC grants are revoked without revoking V3 or editor RPCs',()=>{
 const sql=fs.readFileSync('supabase/migrations/20261224060639_retire_legacy_dictionary_review_rpc.sql','utf8');
 for(const name of ['stage_dictionary_import_reviews','save_dictionary_import_review','decide_dictionary_import_review','apply_dictionary_import_reviews','apply_dictionary_import_operation','sync_dictionary_review_senses','recheck_dictionary_reviews'])assert.ok(sql.includes('public.'+name+'('));
 assert.match(sql,/from public, anon, authenticated, service_role/);assert.doesNotMatch(sql,/dictionary_v3_|create_dictionary_edit_review|save_dictionary_review|approve_dictionary_review/);
});
