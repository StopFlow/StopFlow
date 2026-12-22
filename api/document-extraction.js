'use strict';
// A stale shortcut must never trigger a paid AI scan.
module.exports=function retired(req,res){
 res.setHeader('Cache-Control','no-store');
 return res.status(410).json({status:'SCAN_RETIRED',draft_preserved:true});
};
