-- PostgreSQL en mémoire uniquement. Aucune connexion au pilote.
create schema auth;
create schema private;
create role authenticated;
create role anon;
grant usage on schema private,auth to authenticated;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('app.actor',true),'')::uuid
$$;
create table public.profiles (id uuid primary key, role text, actif boolean);
create table public.pilot_registration_requests (profile_id uuid, status text);
create table private.pilot_owner_config (owner_id uuid, activation_complete boolean, singleton boolean);
create table public.profile_permissions (profile_id uuid, permission_key text not null, scope text not null,
 constraint profile_permissions_key_scope_check CHECK ((((permission_key = ANY (ARRAY['ideas.share'::text, 'banners.manage'::text, 'settings.manage'::text])) AND (scope = 'global'::text)) OR ((permission_key = ANY (ARRAY['temperatures.use'::text, 'temperatures.readings.use'::text, 'temperatures.equipment.manage'::text, 'lunchs.view'::text, 'lunchs.manage'::text, 'monthly_suggestions.view'::text, 'monthly_suggestions.manage'::text])) AND (scope = 'cuisine'::text)) OR ((permission_key = ANY (ARRAY['inventory.use'::text, 'history.view'::text, 'checklists.run'::text, 'orders.manage'::text, 'checklists.review'::text, 'checklists.templates.manage'::text, 'alerts.view'::text, 'suppliers.manage'::text, 'articles.manage'::text])) AND (scope = ANY (ARRAY['cuisine'::text, 'salle'::text, 'nettoyage'::text]))))),
 primary key(profile_id,permission_key,scope));
create function private.is_operational_department(p_scope text) returns boolean language sql immutable as $$select p_scope in ('cuisine','salle','nettoyage')$$;
CREATE OR REPLACE FUNCTION private.is_known_permission_key(p_permission_key text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select coalesce(p_permission_key in (
    'inventory.use','history.view','checklists.run',
    'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
    'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage',
    'ideas.share','orders.manage','checklists.review','checklists.templates.manage',
    'alerts.view','banners.manage','suppliers.manage','articles.manage','settings.manage'
  ),false);
$function$;
CREATE OR REPLACE FUNCTION private.is_valid_permission_scope(p_permission_key text, p_scope text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case
    when p_permission_key in ('ideas.share','banners.manage','settings.manage') then p_scope='global'
    when p_permission_key in (
      'temperatures.use','temperatures.readings.use','temperatures.equipment.manage',
      'lunchs.view','lunchs.manage','monthly_suggestions.view','monthly_suggestions.manage'
    ) then p_scope='cuisine'
    when p_permission_key in (
      'inventory.use','history.view','checklists.run','orders.manage',
      'checklists.review','checklists.templates.manage','alerts.view',
      'suppliers.manage','articles.manage'
    ) then private.is_operational_department(p_scope)
    else false
  end;
$function$;
CREATE OR REPLACE FUNCTION private.pilot_account_active(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT FROM public.profiles p WHERE p.id=p_user AND p.actif
 AND NOT EXISTS(SELECT FROM public.pilot_registration_requests r WHERE r.profile_id=p.id AND r.status<>'approved')
 AND NOT EXISTS(SELECT FROM private.pilot_owner_config c WHERE c.owner_id=p.id AND NOT c.activation_complete));
$function$;
CREATE OR REPLACE FUNCTION private.pilot_is_owner()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS(SELECT FROM private.pilot_owner_config c JOIN public.profiles p ON p.id=c.owner_id
 WHERE c.singleton AND p.id=auth.uid() AND p.role='admin' AND private.pilot_account_active(p.id));
$function$;
CREATE OR REPLACE FUNCTION private.has_permission_for_user(p_user_id uuid, p_permission_key text, p_scope text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT private.is_known_permission_key(p_permission_key) AND private.is_valid_permission_scope(p_permission_key,p_scope)
 AND private.pilot_account_active(p_user_id) AND (
 EXISTS(SELECT FROM public.profiles p WHERE p.id=p_user_id AND p.role='admin') OR
 EXISTS(SELECT FROM public.profile_permissions p WHERE p.profile_id=p_user_id AND p.permission_key=p_permission_key AND p.scope=p_scope));
$function$;
CREATE OR REPLACE FUNCTION private.has_permission(p_permission_key text, p_scope text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.has_permission_for_user(auth.uid(),p_permission_key,p_scope);
$function$;
CREATE OR REPLACE FUNCTION private.can_read_catalog_department(p_department text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.has_permission('inventory.use',p_department)
      or private.has_permission('suppliers.manage',p_department)
      or private.has_permission('articles.manage',p_department)
      or private.has_permission('orders.manage',p_department);
$function$;
create table public.pilot_products(id uuid primary key,name text,active boolean,department text);
create table public.suppliers(id uuid primary key,name text,active boolean);
create table public.pilot_product_offers(id uuid primary key,product_id uuid,supplier_id uuid,active boolean,
 supplier_reference text,pack_quantity numeric,pack_unit text,currency text,price_source uuid);
create table public.pilot_trade_documents(id uuid primary key,supplier_id uuid,departments text[],document_date date,
 phase text,kind text,discarded_at timestamptz,receipt_state text);
create table public.pilot_price_history(id uuid primary key,offer_id uuid,document_id uuid,price_date date,
 pack_quantity numeric,pack_unit text,pack_price numeric,basis text,discount numeric);
insert into public.profiles values ('00000000-0000-4000-8000-000000000001','admin',true),
 ('00000000-0000-4000-8000-000000000002','employe',true),
 ('00000000-0000-4000-8000-000000000003','employe',false);
insert into public.profile_permissions values ('00000000-0000-4000-8000-000000000002','checklists.run','cuisine');
insert into public.suppliers values ('00000000-0000-4000-8000-000000000010','Marché démo',true);
insert into public.pilot_products select ('00000000-0000-4000-8000-0000000000'||v.id)::uuid, v.name,true,dep
 from (values (11,'Chocolat noir 2,5 kg','cuisine'),(12,'Œufs frais • 30','cuisine'),(13,'Sucre','cuisine'),
 (14,'Crème 35 %','cuisine'),(15,'Lait entier','cuisine'),(16,'Article sans achat','cuisine'),(17,'Boisson exemple','salle')) v(id,name,dep);
insert into public.pilot_product_offers select id,id,'00000000-0000-4000-8000-000000000010',true,
 'REF-'||right(id::text,2),1,'piece','EUR',null from public.pilot_products;
insert into public.pilot_trade_documents values ('00000000-0000-4000-8000-000000000020',
 '00000000-0000-4000-8000-000000000010','{cuisine}','2026-12-01','applied','invoice',null,'legacy_received');
insert into public.pilot_price_history select gen_random_uuid(),('00000000-0000-4000-8000-0000000000'||v.id)::uuid,
 '00000000-0000-4000-8000-000000000020','2026-12-01',v.pack,v.unit,v.price,'HT',v.discount
 from (values (11,1,'piece',25,20),(12,1,'piece',6,0),(13,5,'kg',5,0),(14,1,'l',6,0),(15,1,'l',1.25,0)) v(id,pack,unit,price,discount);

-- Simulation locale de la preuve serveur du pilote, sans secret réel.
create schema extensions;
create function extensions.digest(text,text) returns bytea language sql immutable as $$
 select sha256(convert_to($1,'UTF8')) where $2='sha256'
$$;
create table private.pilot_ai_budget(id boolean primary key, server_token_hash bytea);
insert into private.pilot_ai_budget values(true,extensions.digest(repeat('x',64),'sha256'));
