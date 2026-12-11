-- Allow the optional tendency layout in published template structures.
create or replace function public.creation_validate_structure_node(j jsonb, depth integer default 0) returns void
language plpgsql immutable set search_path='' as $$
declare k text; v jsonb; item jsonb;
begin
 if depth>12 then raise exception 'Template structure too deep';end if;
 if jsonb_typeof(j)='array' then
  if jsonb_array_length(j)>1000 then raise exception 'Template array too large';end if;
  for item in select value from jsonb_array_elements(j) loop perform public.creation_validate_structure_node(item,depth+1);end loop;
 elsif jsonb_typeof(j)='object' then
  for k,v in select key,value from jsonb_each(j) loop
   if not(k=any(array['id','type','title','isTemplate','blocks_version','basicBlock','enabled','basic','name','age','gender','race','avatarUrl','sections','tabs','contents','size','span','height','statisticHeaders','keyValues','key','value','richText','tags','stats','ratings','label','relations','palette','color','tendency','tendencyColumns','left','right','statistics','gallery','galleryAttachmentIds','externalLinks','music','url','description','unit'])) then raise exception 'Unsupported template field: %',k;end if;
   if k=any(array['name','age','gender','race','avatarUrl','richText','url','color']) and v<>'""'::jsonb then raise exception 'Private template value: %',k;end if;
   if k='statisticHeaders' then
    if jsonb_typeof(v)<>'object' or exists(select 1 from jsonb_each(v) h where h.key not in ('label','description','value','unit') or jsonb_typeof(h.value)<>'string' or length(h.value#>>'{}')>200) then raise exception 'Invalid field headers';end if;
    continue;
   end if;
   if k='value' and v not in ('""'::jsonb,'0'::jsonb) then raise exception 'Private numeric or text value';end if;
   if k=any(array['tags','relations','statistics','gallery','galleryAttachmentIds']) and v<>'[]'::jsonb then raise exception 'Private template collection: %',k;end if;
   if k='span' and (jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric not between 4 and 12 or trunc((v#>>'{}')::numeric)<>(v#>>'{}')::numeric) then raise exception 'Invalid span';end if;
   if k='tendencyColumns' and (j->>'type' is distinct from 'tendency' or v not in ('1'::jsonb,'2'::jsonb)) then raise exception 'Invalid tendency columns';end if;
   if k='height' and (jsonb_typeof(v)<>'number' or (v#>>'{}')::numeric not between 120 and 1600) then raise exception 'Invalid height';end if;
   if jsonb_typeof(v) in ('array','object') then perform public.creation_validate_structure_node(v,depth+1);end if;
  end loop;
 end if;
end $$;
