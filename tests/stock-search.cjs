'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../stopflow-121-inventory-model.js');
const catalogue=()=>({
 products:[{name:'Chocolat à pâtisser',id:1,active:true},{name:'Chocolat noir',id:2,active:true},
           {name:'Crème',id:3,active:true},{name:'Chocolat blanc',id:4,active:false}],
 suppliers:[{id:1,name:'Marché',active:true},{id:2,name:'Maison',active:true},{id:3,name:'Ancien',active:false}],
 offers:[{id:7,product_id:1,supplier_reference:'001-BC',supplier_id:1,active:true},
         {id:8,product_id:1,supplier_reference:'001-BC',supplier_id:2,active:true},
         {id:9,product_id:1,supplier_reference:'001-BC',supplier_id:3,active:true},
         {id:10,product_id:2,supplier_reference:'F-9',supplier_id:4,active:true},
         {id:11,product_id:3,supplier_reference:'Z',supplier_id:1,active:false}]
});
test('Inventaire • mots dans le désordre, accents et références par fournisseur',()=>{
 const refs=M.references(catalogue());
 assert.deepEqual(refs.map(x=>x.offer_id),[7,8,9,null,null]);
 assert.notEqual(refs[0].key,refs[1].key);
 assert.deepEqual(M.find(refs,'chocolat').map(x=>x.offer_id),[7,8]);
 assert.deepEqual(M.find(refs,'marche  001-bC   patisser'),[refs[0]]);
 assert.deepEqual(M.find(refs,'maison   Chocolat'),[refs[1]]);
 assert.deepEqual(M.find(refs,'creme'),[refs[3]]);
 assert.deepEqual(M.find(refs,'  '),[]);
 refs[0].name='Cacao';
 assert.equal(M.search(refs[0],'chocolat'),false);
 assert.equal(M.search(refs[0],'cacao'),true);
});
test('Inventaire • une lecture des offres, au plus 40 résultats',()=>{
 const c=catalogue();let scanned=0;
 c.offers=Array.from({length:400},(_,i)=>({id:i,active:true,supplier_id:1,get product_id(){scanned++;return 1;}}));
 const refs=M.references(c);assert.ok(scanned<=c.offers.length*2+1);
 assert.equal(M.find(refs,'chocolat').length,40);
 const small=refs.slice(0,2);
 small.push({get active(){throw Error('lecture au-delà de la limite')}});
 assert.deepEqual(M.find(small,'marche',2),refs.slice(0,2));
});