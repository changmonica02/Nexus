-- Retire legacy transfer entry points without deleting stored review data.
-- The review context reader is still required for existing manual review CAS.
begin;
alter function public.inspect_dictionary_exchange(jsonb) rename to inspect_dictionary_review_context;
drop function if exists public.apply_dictionary_safe_import_reviews(jsonb) restrict;
drop function if exists public.dictionary_exchange_transfer_capabilities() restrict;
commit;
