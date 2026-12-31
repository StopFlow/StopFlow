'use strict';
const {plan}=require('../lib/rc-clock.cjs');
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(req.method!=='POST'||!/^application\/json(?:$|;)/i.test(req.headers['content-type']||''))return res.status(405).json({error:'invalid'});
 try{const {send}=require('@vercel/queue');
  const data=await plan(req.body,req.headers.authorization,req.headers.origin,process.env,send);
  return res.status(data.error==='denied'?403:200).json(data);
 }catch{return res.status(503).json({error:'check'})}
};
