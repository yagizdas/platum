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
test('target controls use bounded half-euro, five-gram and hundred-calorie steps',()=>{
 assert.deepEqual(t.CONTROL_RANGES.maxPrice,{min:1,max:12,step:.5,default:7});
 assert.equal(t.controlValue('maxPrice',6.55),6.5);assert.equal(t.controlValue('maxPrice',6.79),7);
 assert.equal(t.controlValue('maxPrice',0),1);assert.equal(t.controlValue('maxPrice',1000),12);
 assert.equal(t.controlValue('minProtein',43),45);assert.equal(t.controlValue('minProtein',10000),100);
 assert.equal(t.controlValue('maxKcal',0),300);assert.equal(t.controlValue('minKcal',10000),1500);
 assert.equal(t.controlValue('minKcal',760),800);
 assert.equal(t.controlValue('minKcal',1400,{maxKcal:900}),900);
 assert.equal(t.controlValue('maxKcal',300,{minKcal:1000}),1000);
});
test('target panel omits instruction and result-count clutter and the view button',()=>{
 const fs=require('fs'),path=require('path'),html=fs.readFileSync(path.resolve(__dirname,'../menu.html'),'utf8'),js=fs.readFileSync(path.resolve(__dirname,'../assets/meal-targets.js'),'utf8');
 assert.doesNotMatch(html,/targets-view|targets-intro|targets-goal|Set only the limits/);
 assert.match(html,/>Adjust targets<\/button>/);
 assert.match(html,/<dialog id="targets-panel"[^>]*aria-labelledby="targets-title">/);
 assert.doesNotMatch(js,/matching combinations · showing|View lunches/);
 assert.equal((html.match(/type="range"/g)||[]).length,4);
 assert.equal((html.match(/role="switch"/g)||[]).length,3);
 for(const label of ['Price','Protein','Calories'])assert.match(html,new RegExp('>'+label+'<\\/label>'));
 for(const key of t.FIELDS){assert.match(html,new RegExp('id="target-'+key+'"'));assert.match(html,new RegExp('id="target-'+key+'-range"'));}
});
test('dialog drafts leave applied lunches and storage untouched until Apply',async()=>{
 class Element extends EventTarget {
  constructor(){super();this.hidden=true;this.value='';this.checked=false;this.open=false;this.attributes={};this.style={setProperty(){}};}
  setAttribute(k,v){this.attributes[k]=v;}
  showModal(){this.open=true;}
  close(){this.open=false;this.dispatchEvent(new Event('close'));}
  click(){this.dispatchEvent(new Event('click'));}
 }
 const elements=new Map(),previous=global.document;
 global.document={getElementById:id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);}};
 const $=id=>global.document.getElementById(id);let writes=0,fetches=0,updates=0,currentGoal='bulk';
 const storage={getItem:()=>null,setItem:()=>writes++};
 const flush=()=>new Promise(resolve=>setImmediate(resolve));
 const edit=(key,value)=>{const enabled=$('target-'+(key==='minKcal'||key==='maxKcal'?'calories':key)+'-enabled');if(!enabled.checked){enabled.checked=true;enabled.dispatchEvent(new Event('change'));}const number=$('target-'+key);number.value=value;number.dispatchEvent(new Event('change'));};
 try{
  const controls=t.controls({getContext:()=>({campus:c.campus,date:c.date,dataset_id:c.dataset_id,goal:currentGoal,profile:'all',url:'catalog'}),storage,fetcher:async()=>{fetches++;return {ok:true,json:async()=>c};},onUpdate:()=>updates++});
  controls.contextChanged();$('targets-toggle').click();edit('maxPrice','5');
  for(let price=5;price<=10;price+=.5){const r=$('target-maxPrice-range');r.value=price;r.dispatchEvent(new Event('input'));}
  assert.equal($('target-maxPrice').value,'10.00');
  edit('maxPrice','7');
  await new Promise(resolve=>setTimeout(resolve,220));
  assert.equal(fetches,0);assert.equal(writes,0);assert.equal(updates,0);assert.equal(controls.hasLimits(),false);assert.equal(controls.variant(),null);assert.equal($('targets-summary').textContent,'');
  $('targets-form').dispatchEvent(new Event('submit',{cancelable:true}));await flush();
  assert.equal($('targets-panel').open,false);assert.equal(writes,1);assert.equal(fetches,1);assert.equal(updates,2);assert.equal(controls.limits().maxPrice,7);assert.equal(controls.variant().plates[0].total.price_cents,650);
  const applied=controls.variant(),summary=$('targets-summary').textContent;
  for(const dismiss of ['targets-cancel','escape']){
   $('targets-toggle').click();edit('maxPrice','5');
   if(dismiss==='escape')$('targets-panel').dispatchEvent(new Event('cancel',{cancelable:true}));else $(dismiss).click();
   assert.equal(controls.variant(),applied);assert.equal(controls.limits().maxPrice,7);assert.equal($('targets-summary').textContent,summary);assert.equal(writes,1);assert.equal(updates,2);
  }
  $('targets-toggle').click();assert.equal($('target-maxPrice').value,'7.00');$('targets-form').dispatchEvent(new Event('submit',{cancelable:true}));await flush();assert.equal(updates,2);assert.equal(writes,1);
  $('targets-toggle').click();edit('maxPrice','5');currentGoal='cut';controls.contextChanged();assert.equal($('targets-panel').open,false);assert.equal(controls.hasLimits(),false);
  currentGoal='bulk';controls.contextChanged();await flush();assert.equal(controls.limits().maxPrice,7);
  $('targets-reset').click();await flush();assert.equal(controls.hasLimits(),false);assert.equal(controls.variant(),null);
  $('targets-toggle').click();edit('minKcal','1000');edit('maxKcal','800');
  assert.equal($('target-minKcal').value,1000);assert.equal($('target-maxKcal').value,1000);
  assert.equal($('target-minKcal-range').min,300);assert.equal($('target-minKcal-range').max,1500);
  assert.equal($('target-maxKcal-range').attributes['aria-valuemin'],1000);
  $('target-minKcal').value='';$('target-minKcal').dispatchEvent(new Event('change'));assert.equal($('target-minKcal').value,300);
  $('target-maxKcal').value='';$('target-maxKcal').dispatchEvent(new Event('change'));assert.equal($('target-maxKcal').value,1500);
  const calorieToggle=$('target-calories-enabled');calorieToggle.checked=false;calorieToggle.dispatchEvent(new Event('change'));
  assert.equal($('target-calories-editor').hidden,true);assert.equal($('target-minKcal-range').disabled,true);assert.equal($('target-maxKcal-range').disabled,true);
  $('targets-form').dispatchEvent(new Event('submit',{cancelable:true}));await flush();assert.equal(controls.hasLimits(),false);
 }finally{global.document=previous;}
});
