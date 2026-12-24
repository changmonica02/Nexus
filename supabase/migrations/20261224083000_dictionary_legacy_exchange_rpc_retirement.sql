-- Retire the V1/V2 batch writer. Preserve receipts and all review data.
-- No CASCADE: unexpected database dependencies must stop the migration.
begin;
drop function if exists public.apply_dictionary_import_batch(jsonb) restrict;
commit;
