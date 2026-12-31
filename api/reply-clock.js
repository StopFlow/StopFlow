'use strict';
const {QueueClient,send}=require('@vercel/queue');
const {wake}=require('../lib/rc-clock.cjs');
const q=new QueueClient();
module.exports=q.handleNodeCallback(async message=>{await wake(message,process.env,send)});
