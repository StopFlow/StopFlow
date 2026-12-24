'use strict';
// Other modules use synthetic staff with no telephone grants. Serve ONLY the
// authenticated navigation check. Any unexpected journal access fails the test.
const assert=require('node:assert/strict');
module.exports=function mockTeoRights(route){
 const req=route.request();
 assert.equal(req.method(),'POST');
 assert.match(req.headers().authorization||'',/^Bearer \S+$/);
 assert.deepEqual(req.postDataJSON(),{action:'rights'});
 return route.fulfill({json:{owner:false,journal:false,conversation:false,costs:false,training:false,revision:0}});
};
