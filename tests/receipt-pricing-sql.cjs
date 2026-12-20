'use strict';
// Prints a disposable PostgreSQL simulation. It does not connect to a database.
// The issued SQL accepts synthetic data only. It never calls the live publication RPC.
const fs=require('node:fs'),path=require('node:path');
const migration=fs.readFileSync(path.resolve(__dirname,'../supabase/migrations/20261220212838_stopflow_pilot_receipt_units_history.sql'),'utf8');
const candidate=migration.slice(migration.indexOf('CREATE OR REPLACE FUNCTION private.pilot_publish_receipt'));
const isolate=fn=>fn.replaceAll('public.','pg_temp.')
 .replaceAll('private.','pg_temp.')
 .replaceAll('auth.uid()','gen_random_uuid()')
 .replace('pg_temp.is_active_user()','true')
 .replaceAll("pg_temp.has_permission('articles.manage',dep)","true")
 .replaceAll("pg_temp.has_permission('suppliers.manage',dep)","false")
 .replaceAll('pg_temp.pilot_document_access(did)','true')
 .replaceAll('pg_temp.pilot_supplier_in_department(id,dep)','true')
 .replaceAll('pg_temp.pilot_supplier_in_department(s.id,dep)','true')
 .replaceAll('pg_temp.pilot_unit_factor','private.pilot_unit_factor')
 .replaceAll(',17));',',829236));')
 .replace('SECURITY DEFINER','SECURITY INVOKER');
const fixture=isolate(candidate);
if(!fixture.includes('FUNCTION pg_temp.pilot_publish_receipt')||/(?:public|auth)\.|private\.(?!pilot_unit_factor)/.test(fixture)||/SECURITY DEFINER/.test(fixture))throw Error('SQL fixture is not isolated');
const setup=`BEGIN;
SET LOCAL statement_timeout='7s';
SET LOCAL lock_timeout='1s';
CREATE TEMP TABLE pilot_trade_documents(id uuid PRIMARY KEY,supplier_id uuid,reading jsonb,departments text[],completed_control_id uuid,receipt_state text,revision int,updated_at timestamptz,document_date date,document_number text,discarded_at timestamptz) ON COMMIT DROP;
CREATE TEMP TABLE pilot_receipt_control_versions(id uuid,document_id uuid,status text,pdf_file_id uuid,snapshot jsonb) ON COMMIT DROP;
CREATE TEMP TABLE suppliers(id uuid,name text,active boolean,vat_number text) ON COMMIT DROP;
CREATE TEMP TABLE pilot_products (LIKE public.pilot_products INCLUDING DEFAULTS INCLUDING IDENTITY INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE pilot_product_offers (LIKE public.pilot_product_offers INCLUDING DEFAULTS INCLUDING IDENTITY INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE pilot_price_history (LIKE public.pilot_price_history INCLUDING DEFAULTS INCLUDING IDENTITY INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE pilot_catalogue_memories (LIKE private.pilot_catalogue_memories INCLUDING DEFAULTS INCLUDING IDENTITY INCLUDING CONSTRAINTS INCLUDING INDEXES) ON COMMIT DROP;
CREATE TEMP TABLE pilot_document_audit(document_id uuid,actor uuid,action text,revision int,details jsonb) ON COMMIT DROP;
`;
const cases=`CREATE TEMP TABLE results(test text,ok boolean) ON COMMIT DROP;
CREATE FUNCTION pg_temp.simulate_receipt(code text, rows_in jsonb, when_doc date DEFAULT '2026-03-01', sid uuid DEFAULT 'aaaa1111-1111-4111-8111-111111111111') RETURNS jsonb LANGUAGE plpgsql SET search_path='' AS $t$
DECLARE did uuid=gen_random_uuid(); cid uuid=gen_random_uuid(); lines jsonb;
BEGIN
 SELECT jsonb_agg(jsonb_build_object('type','product','source_line_id',gen_random_uuid(),'source_file_id',gen_random_uuid(),'supplier_reference','001Z','description','ARTICLE TEST','quantity','2','unit','kg','unit_price','4,50','line_total','9','currency','EUR','basis','HT','received_quantity','2','uncertain_fields',jsonb_build_array())||r) INTO lines FROM jsonb_array_elements(rows_in) r;
 INSERT INTO pg_temp.pilot_trade_documents(id,supplier_id,reading,departments,completed_control_id,receipt_state,revision,document_date,document_number) VALUES(did,sid,jsonb_build_object('lines',lines),ARRAY['cuisine'],cid,'complete',1,when_doc,code);
 INSERT INTO pg_temp.pilot_receipt_control_versions VALUES(cid,did,'completed',gen_random_uuid(),jsonb_build_object('control',jsonb_build_object('lines',lines)));
 RETURN pg_temp.pilot_publish_receipt(did,'cuisine',NULL);
END $t$;
INSERT INTO pg_temp.suppliers VALUES ('aaaa1111-1111-4111-8111-111111111111','TEST 1',true,''),('bbbb1111-1111-4111-8111-111111111111','TEST 2',true,'');
INSERT INTO pg_temp.results SELECT 'valid',(pg_temp.simulate_receipt('A1','[{}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'duplicate',(pg_temp.simulate_receipt('A1','[{}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'conflicting_copy',(pg_temp.simulate_receipt('A1','[{"unit_price":"6","line_total":"12"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'different_supplier',(pg_temp.simulate_receipt('A1','[{}]','2026-03-01','bbbb1111-1111-4111-8111-111111111111')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'different_date',(pg_temp.simulate_receipt('A1','[{"unit_price":"5","line_total":"10"}]','2026-03-04')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'older',(pg_temp.simulate_receipt('A4','[{"unit_price":"6","line_total":"12"}]','2026-02-02')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'uncertain_quantity',(pg_temp.simulate_receipt('B1','[{"uncertain_fields":["quantity"]}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'different_reference',(pg_temp.simulate_receipt('A1','[{"supplier_reference":"01Z"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'blank_unit',(pg_temp.simulate_receipt('B2','[{"supplier_reference":"extra","unit":""}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'numeric_code',(pg_temp.simulate_receipt('B3','[{"supplier_reference":"bad","unit":"2"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'unknown_unit',(pg_temp.simulate_receipt('B4','[{"unit":"?"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'uncertain_ref',(pg_temp.simulate_receipt('B5','[{"uncertain_fields":["supplier_reference"]}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'wrong_type',(pg_temp.simulate_receipt('B6','[{"type":"deposit"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'unit_not_proven',(pg_temp.simulate_receipt('B7','[{"unit":"pièce","uncertain_fields":["unit"]}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'uncertain_price',(pg_temp.simulate_receipt('B8','[{"uncertain_fields":["unit_price"]}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'quantity_missing',(pg_temp.simulate_receipt('B9','[{"quantity":""}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'currency_missing',(pg_temp.simulate_receipt('B10','[{"currency":""}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'wrong_total',(pg_temp.simulate_receipt('B11','[{"line_total":"3"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'incompatible',(pg_temp.simulate_receipt('B12','[{"unit":"piece"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'missing',(pg_temp.simulate_receipt('B13','[{"incident_kind":"missing"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'zero',(pg_temp.simulate_receipt('B14','[{"received_quantity":"0"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'pack',(pg_temp.simulate_receipt('B15','[{"supplier_reference":"pk","pack_quantity":"2.5","pack_unit":"kg"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'implicit_basis',(pg_temp.simulate_receipt('B16','[{"supplier_reference":"Y","unit":"Pcs.","basis":""}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'internal',(pg_temp.simulate_receipt('C1','[{"supplier_reference":"","description":"Carottes test"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'internal_again',(pg_temp.simulate_receipt('C2','[{"supplier_reference":"","description":"Carottes test"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'split',(pg_temp.simulate_receipt('C3','[{},{}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'conflict_inside',(pg_temp.simulate_receipt('C4','[{"unit_price":"5","line_total":"10"},{}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'tentative_basis',(pg_temp.simulate_receipt('C5','[{"supplier_reference":"Y2","uncertain_fields":["basis"]}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'newcode_case',(pg_temp.simulate_receipt('C6','[{"supplier_reference":"001z","unit":"L"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'promo_no_unit',(pg_temp.simulate_receipt('C7','[{"unit":"","description":"Offre achetez plus payez moins","supplier_reference":"promo"}]')->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'no_date',(pg_temp.simulate_receipt('C8','[{}]',NULL)->>'prices')::int=0;
INSERT INTO pg_temp.results SELECT 'zero_price',(pg_temp.simulate_receipt('C9','[{"supplier_reference":"zero","unit_price":"0","line_total":"0"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'different_numbers',(pg_temp.simulate_receipt('D1','[{"supplier_reference":"extra","unit":"g"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results SELECT 'liter',(pg_temp.simulate_receipt('D3','[{"supplier_reference":"L","unit":"litres"}]')->>'prices')::int=1;
INSERT INTO pg_temp.results VALUES
 ('latest_not_overwritten',(SELECT pack_price=5 FROM pg_temp.pilot_product_offers WHERE supplier_reference='001Z' AND supplier_id='aaaa1111-1111-4111-8111-111111111111')),
 ('pack_quantity_preserved',(SELECT pack_quantity=2.5 AND pack_price=4.5 FROM pg_temp.pilot_product_offers WHERE supplier_reference='pk')),
 ('unknown_basis_not_inferred',(SELECT count(*)=2 FROM pg_temp.pilot_product_offers WHERE supplier_reference IN ('Y','Y2') AND price_basis IS NULL)),
 ('safe_unit',(SELECT pack_unit='piece' FROM pg_temp.pilot_product_offers WHERE supplier_reference='Y')),
 ('keep_unknown_article',(SELECT count(*)=1 FROM pg_temp.pilot_product_offers WHERE supplier_reference='bad' AND pack_price IS NULL)),
 ('zero_preserved',(SELECT pack_price=0 FROM pg_temp.pilot_product_offers WHERE supplier_reference='zero')),
 ('same_internal',(SELECT count(*)=1 FROM pg_temp.pilot_product_offers WHERE characteristics->>'reference_origin'='internal')),
 ('no_duplicate_price',(SELECT count(*)=15 FROM pg_temp.pilot_price_history));
SELECT count(*) as tests,count(*) filter(where ok) as passed,array_agg(test) filter(where ok is not true) failed FROM pg_temp.results;ROLLBACK;`;
process.stdout.write(setup+fixture+cases);
