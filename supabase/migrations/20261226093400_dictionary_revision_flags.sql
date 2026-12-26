create table public.dictionary_revision_flags (
 entry_id uuid primary key references public.dictionary_entries(id) on delete cascade,
 revision uuid not null default gen_random_uuid(),
 issue_types integer[] not null check(cardinality(issue_types) between 1 and 8 and issue_types <@ array[1,2,3,4,5,6,7,8]),
 note text not null default '' check(length(note)<=4000),
 marked_by uuid not null
);
alter table public.dictionary_revision_flags enable row level security;
revoke all on public.dictionary_revision_flags from public,anon;
grant select,insert,update,delete on public.dictionary_revision_flags to authenticated;
create policy dictionary_revision_flags_admin on public.dictionary_revision_flags for all to authenticated using ((select public.is_dictionary_admin())) with check ((select public.is_dictionary_admin()) and marked_by=(select auth.uid()));
