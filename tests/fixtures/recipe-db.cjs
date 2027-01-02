'use strict';
const fs=require('node:fs'),path=require('node:path');
const actor=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function setup(){
 const {PGlite}=require('@electric-sql/pglite');
 const db=new PGlite();
 const exec=file=>db.exec(fs.readFileSync(path.resolve(__dirname,file),'utf8'));
 await exec('recipe-db.sql');
 await exec('../../supabase/migrations/20270101084707_stopflow_recettes_chacroque.sql');
 await exec('../../supabase/migrations/20270101093527_stopflow_recipe_sheets.sql');
 await exec('../../supabase/migrations/20270101103042_stopflow_recipe_labour.sql');
 await exec('../../supabase/migrations/20270101104050_stopflow_recipe_rate_optional.sql');
 await exec('../../supabase/migrations/20270101172321_stopflow_atelier.sql');
 await exec('../../supabase/migrations/20270102080951_stopflow_transmissions_pannes.sql');
 async function use(n,grants=[]){
   await db.exec("reset role");
   if(n===2||n===3){
     await db.query("delete from public.profile_permissions where profile_id=$1 and scope='global'",[actor(n)]);
     for(const key of grants)await db.query("insert into public.profile_permissions values($1,$2,'global')",[actor(n),key]);
   }
   await db.query("select set_config('app.actor',$1,false)",[n?actor(n):'']);
   await db.exec('set role '+(n?'authenticated':'anon'));
 }
 const value=async(sql,args)=>(await db.query(sql,args)).rows[0].result;
 const book=()=>value('select public.pilot_recipe_book() result');
 const save=(id,rev,changes)=>value('select public.pilot_recipe_save($1,$2,$3) result',[id,rev,JSON.stringify(changes)]);
 await use(1);
 return {db,book,save,use};
}
module.exports={setup,actor};
