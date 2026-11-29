const {test}=require('node:test'),assert=require('node:assert/strict');
const t=require('../assets/meal-targets.js');
const part=(id,count,grams)=>({id,name:id,name_en:id,role:'main',count,unit:'scoop',weight_g:grams,price_source:'eat-api',price_cents:100,is_vegan:true});
const c={schema_version:1,date:'2026-12-03',campus:'arcisstr',dataset_id:'frozen',profiles:t.PROFILES,policy:{bulk:.5,cut:.8,budget:.8},portions:[part('A',3,450),part('A',2,300),part('B',2,300)],candidates:[[[0],800,100000,6000,2000,7000,450,450,10,10,10,63],[[1],650,75000,4500,1500,5000,300,300,9,9,9,63],[[2],500,60000,4000,1000,4000,300,300,8,8,8,63]]};
test('price filtering precedes selection of the best portion for a dish set',()=>{
 t.validate(c);const r=t.query(c,{goal:'bulk',limits:{maxPrice:7,minProtein:40}});assert.equal(r.match_count,2);assert.equal(r.plates[0].items[0].count,2);assert.equal(r.plates[0].total.price_cents,650);assert.ok(r.plates.every(p=>p.total.price_cents<=700));
 assert.equal(t.query(c,{goal:'bulk'}).plates[0].items[0].count,3);
});
test('bounds are inclusive and are never silently loosened',()=>{
 assert.equal(t.query(c,{limits:{maxPrice:6.5,minProtein:45,minKcal:750,maxKcal:750}}).match_count,1);
 const r=t.query(c,{limits:{maxPrice:0}});assert.equal(r.plates.length,0);assert.equal(r.state,'unavailable');assert.match(r.message,/No lunch combinations/);
 assert.throws(()=>t.query(c,{limits:{minKcal:900,maxKcal:800}}),/Minimum calories/);
 assert.throws(()=>t.normalize({maxPrice:-1}));assert.throws(()=>t.normalize({maxPrice:7.001}));assert.equal(t.normalize({maxPrice:0}).maxPrice,0);
});
test('candidate identity and dietary/goal eligibility are enforced',()=>{
 assert.throws(()=>t.validate(c,{date:'2026-12-04',campus:'arcisstr',dataset_id:'frozen'}),/does not match/);
 const d=structuredClone(c);d.candidates[1][11]=1;d.candidates[0][8]=null;
 const r=t.query(d,{goal:'bulk',profile:'vegan'});assert.equal(r.match_count,1);assert.equal(r.plates[0].items[0].id,'B');
 const hidden=t.query(c,{excluded:key=>key==='A'});assert.equal(hidden.match_count,1);assert.equal(hidden.plates[0].items[0].id,'B');
});
test('MMR still uses dish identity and does not manufacture novelty through larger portions',()=>{
 const a={core:new Map([['a',1]]),side:new Map()},b={core:new Map([['b',1]]),side:new Map()};assert.equal(t.similarity(a,a),1);assert.equal(t.similarity(a,b),0);
});
