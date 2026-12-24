'use strict';
const {run}=require('../lib/teo-journal.cjs');
module.exports=async function journal(req,res){
 res.setHeader('Cache-Control','private, no-store, max-age=0');
 res.setHeader('X-Robots-Tag','noindex');
 if(req.method!=='POST')return res.status(405).json({error:'POST_REQUIRED'});
 if(!req.headers.authorization)return res.status(401).json({error:'AUTH_REQUIRED'});
 if(!/^application\/json\b/i.test(req.headers['content-type']||'')||Number(req.headers['content-length']||0)>8192)return res.status(400).json({error:'INVALID'});
 try{
  const result=await run(process.env,req.headers.authorization,req.body);
  return res.status(200).json(result);
 }catch(e){
  const code=[400,401,403,404,409,429,502,503].includes(e.status)?e.status:503;
  return res.status(code).json({error:'JOURNAL_UNAVAILABLE'});
 }
};
