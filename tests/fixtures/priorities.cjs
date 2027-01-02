'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=async function install(db){
 await db.exec(`reset role;
  alter table public.pilot_trade_documents add column author_id uuid;
  create table public.temperature_equipment(id uuid primary key,department text,active boolean);
  create table public.temperature_readings(equipment_id uuid,department text,recorded_at timestamptz);
  create table public.checklist_runs(performed_by uuid,department text,status text);
  create function private.pilot_document_access(doc uuid,writing boolean default false) returns boolean language sql stable as $$
   select exists(select from public.pilot_trade_documents d where d.id=doc and d.discarded_at is null
    and not exists(select from unnest(d.departments) x where not private.can_read_catalog_department(x)))$$;
 `);
 await db.exec(fs.readFileSync(path.resolve(__dirname,'../../supabase/migrations/20270102094424_stopflow_priorites_service.sql'),'utf8'));
};
