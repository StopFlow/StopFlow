-- Fiches de cuisine. Aucun changement de profil, d'autorisation ou de prix.
create table private.pilot_recipe_pdfs (
 recipe_id uuid primary key references private.pilot_recipes(id) on delete cascade,
 revision integer not null check (revision>0),
 content bytea not null check (octet_length(content) between 500 and 1048576),
 created_at timestamptz not null default now()
);
create table private.pilot_recipe_corrections (
 id uuid primary key,
 actor uuid not null,
 created_at timestamptz not null default now(),
 state text not null check (state in ('reserved','completed','uncertain')),
 input_tokens integer, output_tokens integer,
 estimated_microusd bigint not null check (estimated_microusd>=0)
);
alter table private.pilot_recipe_pdfs enable row level security;
alter table private.pilot_recipe_corrections enable row level security;
create policy recipe_pdf_direct_deny on private.pilot_recipe_pdfs as restrictive for all using (false) with check (false);
create policy recipe_ai_direct_deny on private.pilot_recipe_corrections as restrictive for all using (false) with check (false);
revoke all on private.pilot_recipe_pdfs,private.pilot_recipe_corrections from public,anon,authenticated;

-- Le serveur emploie la session de la personne et la preuve serveur du pilote.
-- Il ne reçoit pour le PDF qu'une projection technique de la version courante.
create function private.sf138_sheet(p_action text,p_id uuid,p_revision integer,p_data jsonb,p_server_token text)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
 actor_id uuid:=auth.uid(); token_hash bytea;
 rec private.pilot_recipes%rowtype; doc bytea; ingredients jsonb;
 used bigint; i integer; o integer; cost bigint:=60000;
begin
 if actor_id is null or not private.has_permission('recipes.view','global') or p_id is null then
   raise exception 'RECIPE_ACCESS' using errcode='42501';
 end if;
 select server_token_hash into token_hash from private.pilot_ai_budget where id;
 if p_server_token is null or length(p_server_token)<>64 or token_hash is null
    or extensions.digest(p_server_token,'sha256') is distinct from token_hash then
   raise exception 'RECIPE_SERVER' using errcode='42501';
 end if;
 if p_action in ('sheet','cache') then
   select * into rec from private.pilot_recipes where id=p_id for share;
   if not found or p_revision is distinct from rec.revision then
     raise exception 'RECIPE_CONFLICT' using errcode='40001';
   end if;
   if p_action='cache' then
     -- Seul le serveur construit les octets à partir de la fiche en base.
     -- Deux rendus simultanés de la même version ne se remplacent pas.
     doc:=decode(p_data->>'content','base64');
     if doc is null or substring(doc from 1 for 5)<>convert_to('%PDF-','UTF8') then
       raise exception 'RECIPE_PDF' using errcode='22023';
     end if;
     insert into private.pilot_recipe_pdfs as stored(recipe_id,revision,content)
       values(p_id,rec.revision,doc)
       on conflict(recipe_id) do update set content=excluded.content,revision=excluded.revision,created_at=now()
       where stored.revision<excluded.revision;
   end if;
   select content into doc from private.pilot_recipe_pdfs where recipe_id=p_id and revision=rec.revision;
   if found then return jsonb_build_object('content',encode(doc,'base64')); end if;
   select jsonb_agg(jsonb_build_object('label',coalesce(p.name,'Article introuvable'),
     'qty',v.item->'qty','unit',v.item->>'unit') order by v.ord) into ingredients
   from jsonb_array_elements(rec.items) with ordinality as v(item,ord)
     left join public.pilot_product_offers a on a.id=(v.item->>'offer')::uuid
     left join public.pilot_products p on p.id=a.product_id;
   return jsonb_build_object('sheet',jsonb_build_object('title',rec.title,'servings',rec.servings,
     'unit',rec.unit,'notes',rec.notes,'revision',rec.revision,'items',ingredients,
     'updated',to_char(rec.updated_at at time zone 'Europe/Brussels','DD/MM/YYYY')));
 end if;
 if not private.has_permission('recipes.manage','global') or p_action is null
    or p_action not in ('reserve','complete','uncertain') then
   raise exception 'RECIPE_EDIT' using errcode='42501';
 end if;
 -- Enveloppe d'essai indépendante. Aucun texte de préparation dans ce journal.
 perform pg_advisory_xact_lock(13870101);
 if p_action='reserve' then
   if exists(select from private.pilot_recipe_corrections where id=p_id) then
     return jsonb_build_object('claimed',false);
   end if;
   select coalesce(sum(estimated_microusd),0) into used from private.pilot_recipe_corrections;
   if used+cost>500000 then raise exception 'RECIPE_AI_LIMIT' using errcode='54000'; end if;
   insert into private.pilot_recipe_corrections(id,actor,state,estimated_microusd)
     values(p_id,actor_id,'reserved',cost);
   return jsonb_build_object('claimed',true);
 end if;
 i:=(p_data->>'input_tokens')::integer; o:=(p_data->>'output_tokens')::integer;
 if i between 0 and 40000 and o between 0 and 6000 then
    cost:=ceil(i*0.75+o*4.5)::bigint;
 elsif p_action='complete' then
    raise exception 'RECIPE_AI_USAGE' using errcode='22023';
 else
    i:=null; o:=null;
 end if;
 update private.pilot_recipe_corrections set state=case when p_action='complete' then 'completed' else 'uncertain' end,
   estimated_microusd=cost,input_tokens=i,output_tokens=o
   where id=p_id and actor=actor_id and state='reserved';
 if not found then raise exception 'RECIPE_AI_STATE' using errcode='40001'; end if;
 return jsonb_build_object('confirmed',true);
end;
$$;
create function public.pilot_recipe_sheet(p_action text,p_id uuid,p_revision integer,p_data jsonb,p_server_token text)
returns jsonb language sql security invoker set search_path=''
as $$select private.sf138_sheet(p_action,p_id,p_revision,p_data,p_server_token)$$;
revoke all on function private.sf138_sheet(text,uuid,integer,jsonb,text),
 public.pilot_recipe_sheet(text,uuid,integer,jsonb,text) from public,anon,authenticated;
grant execute on function private.sf138_sheet(text,uuid,integer,jsonb,text),
 public.pilot_recipe_sheet(text,uuid,integer,jsonb,text) to authenticated;
