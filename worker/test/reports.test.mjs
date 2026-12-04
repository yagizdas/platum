import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {plateKey,validateReport} from '../src/index.js';

const state=mkdtempSync(join(tmpdir(),'mensa-reports-'));
const wrangler=join(process.cwd(),'node_modules/wrangler/bin/wrangler.js');
const endpoint='http://127.0.0.1:8799';
const env={...process.env,WRANGLER_SEND_METRICS:'false',CI:'true'};
let server,logs='';
const body=(device_id=randomUUID(),extra={})=>({date:'2026-11-06',variant:'bulk_all',
  plate_dish_ids:['aaaaaaaaaaaaaaaa','bbbbbbbbbbbbbbbb'],tapped_dish_id:'aaaaaaaaaaaaaaaa',device_id,...extra});
const post=data=>fetch(endpoint+'/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});

before(async()=>{
  const result=spawnSync(process.execPath,[wrangler,'d1','migrations','apply','DB','--local','--persist-to',state],{env,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr+result.stdout);
  server=spawn(process.execPath,[wrangler,'dev','--ip','127.0.0.1','--port','8799','--persist-to',state,'--var','ANALYTICS_ADMIN_TOKEN:local-test-key'],{env,stdio:['ignore','pipe','pipe']});
  server.stdout.on('data',chunk=>{logs+=chunk;});server.stderr.on('data',chunk=>{logs+=chunk;});
  for(let i=0;i<300;i++) {
    try {if((await fetch(endpoint+'/broken?date=2026-11-06')).ok) return;} catch(_) {}
    if(server.exitCode!==null) break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.fail('wrangler dev did not become ready: '+logs);
}, {timeout:45000});
after(async()=>{
  if(server && server.exitCode===null) {
    const exited=new Promise(resolve=>server.once('exit',resolve));server.kill('SIGTERM');await exited;
  }
  rmSync(state,{recursive:true,force:true});
});

test('two distinct devices break a plate; repeat reports and variant changes do not add votes',async()=>{
  const report=body();
  assert.equal((await post(report)).status,201);
  assert.equal((await post({...report,variant:'cut_all'})).status,201);
  assert.deepEqual((await (await fetch(endpoint+'/broken?date='+report.date)).json()).broken,[]);
  assert.equal((await post({...report,device_id:randomUUID(),variant:'budget_all'})).status,201);
  assert.deepEqual((await (await fetch(endpoint+'/broken?date='+report.date)).json()).broken,[plateKey(report.plate_dish_ids)]);
  assert.deepEqual((await (await fetch(endpoint+'/broken?date=2026-11-09')).json()).broken,[]);
});
test('max three submissions per device per Berlin day across menu dates, including simultaneous requests',async()=>{
  const device=randomUUID();
  const responses=await Promise.all(Array.from({length:10},(_,i)=>post(body(device,{date:i%2?'2026-11-09':'2026-11-10'}))));
  assert.equal(responses.filter(r=>r.status===201).length,3);
  assert.equal(responses.filter(r=>r.status===429).length,7);
});
test('raw reports retain date, variant, dish IDs, tapped dish and random device ID',async()=>{
  const report=body(randomUUID(),{tapped_dish_id:'other'});
  assert.equal((await post(report)).status,201);
  const result=spawnSync(process.execPath,[wrangler,'d1','execute','DB','--local','--persist-to',state,'--json',
    '--command',`SELECT * FROM reports WHERE device_id = '${report.device_id}'`],{env,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const row=JSON.parse(result.stdout)[0].results[0];
  for(const key of ['date','variant','tapped_dish_id','device_id']) assert.equal(row[key],report[key]);
  assert.deepEqual(JSON.parse(row.plate_dish_ids),report.plate_dish_ids);
  assert(row.report_day && row.created_at);
});
test('invalid payloads and origins are rejected and browser preflight works',async()=>{
  assert.equal((await post(body(randomUUID(),{tapped_dish_id:'ffffffffffffffff'}))).status,400);
  assert.equal((await post(body(randomUUID(),{date:'2026-02-30'}))).status,400);
  assert.equal((await fetch(endpoint+'/broken?date=bad')).status,400);
  assert.equal((await fetch(endpoint+'/broken?date=2026-11-06',{headers:{Origin:'https://untrusted.example'}})).status,403);
  const response=await fetch(endpoint+'/report',{method:'OPTIONS',headers:{Origin:'http://127.0.0.1:8000','Access-Control-Request-Method':'POST'}});
  assert.equal(response.status,204);assert.equal(response.headers.get('Access-Control-Allow-Origin'),'http://127.0.0.1:8000');
});
test('strict validation rejects duplicate dishes, extra fields and invalid UUIDs',()=>{
  assert(validateReport(body()));
  assert(!validateReport(body(randomUUID(),{plate_dish_ids:['aaaaaaaaaaaaaaaa','aaaaaaaaaaaaaaaa']})));
  assert(!validateReport({...body(),personal_data:'no'}));
  assert(!validateReport(body('not-a-uuid')));
});

test('campus reports and broken-plate votes remain isolated even for identical dates and dishes',async()=>{
  const date='2026-11-12',ids=['cccccccccccccccc'];
  const garching=body(randomUUID(),{date,campus:'garching',plate_dish_ids:ids,tapped_dish_id:ids[0]});
  assert.equal((await post(garching)).status,201);
  assert.equal((await post({...garching,device_id:randomUUID()})).status,201);
  assert.deepEqual((await (await fetch(endpoint+'/broken?date='+date+'&campus=garching')).json()).broken,ids);
  assert.deepEqual((await (await fetch(endpoint+'/broken?date='+date)).json()).broken,[]);
  assert.equal((await post({...garching,campus:'unknown'})).status,400);
  assert.equal((await post({...garching,campus:null})).status,400);
  assert.equal((await fetch(endpoint+'/broken?date='+date+'&campus=unknown')).status,400);
});

test('daily device limit applies across both campuses',async()=>{
  const device=randomUUID();
  const responses=await Promise.all(Array.from({length:8},(_,i)=>post(body(device,{campus:i%2?'garching':'arcisstr'}))));
  assert.equal(responses.filter(r=>r.status===201).length,3);
  assert.equal(responses.filter(r=>r.status===429).length,5);
});

test('ordinary availability requests produce only bounded daily totals, without consent or identifiers',async()=>{
  const insert=spawnSync(process.execPath,[wrangler,'d1','execute','DB','--local','--persist-to',state,'--json',
    '--command',"INSERT INTO traffic_daily VALUES ('1999-01-01','availability_requests','arcisstr',10)"],{env,encoding:'utf8'});
  assert.equal(insert.status,0,insert.stderr);
  assert.equal((await fetch(endpoint+'/broken?date=2026-11-06&campus=garching',{
    headers:{Cookie:'plato-privacy-v1=denied','CF-Connecting-IP':'192.0.2.50','User-Agent':'private-browser'}
  })).status,200);
  const result=spawnSync(process.execPath,[wrangler,'d1','execute','DB','--local','--persist-to',state,'--json',
    '--command','SELECT * FROM traffic_daily'],{env,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr);
  const rows=JSON.parse(result.stdout)[0].results;
  assert(rows.some(row=>row.bucket==='garching'&&row.requests>=1));
  for(const row of rows){
    assert.notEqual(row.day,'1999-01-01');
    assert.deepEqual(Object.keys(row).sort(),['bucket','day','metric','requests']);
    assert.equal(row.metric,'availability_requests');
    assert.match(row.day,/^\d{4}-\d{2}-\d{2}$/);
  }
});

function query(sql){
  const result=spawnSync(process.execPath,[wrangler,'d1','execute','DB','--local','--persist-to',state,'--json','--command',sql],{env,encoding:'utf8'});
  assert.equal(result.status,0,result.stderr+result.stdout);return JSON.parse(result.stdout)[0].results;
}
test('concurrent production requests deduplicate daily visitors and count same-day returns after inactivity',async()=>{
  const headers={Origin:'https://eatplato.de','CF-Connecting-IP':'192.0.2.100','User-Agent':'Mozilla/5.0 (Windows NT 10.0) Chrome/132.0 Safari/537.36'};
  const get=(extra={})=>fetch(endpoint+'/broken?date=2026-11-30',{headers:{...headers,...extra}});
  await Promise.all(Array.from({length:12},()=>get()));
  let rows=query('SELECT * FROM visitor_daily');
  assert.equal(rows.length,1);assert.equal(rows[0].estimated_visitors,1);assert.equal(rows[0].requests,12);assert.equal(rows[0].visits,1);assert.equal(rows[0].repeat_visitors,0);
  // Move both the visitor timestamp and its aggregate into the previous hour.
  // Rewinding only last_seen can falsely count the same person twice in the current hour.
  query('UPDATE visitor_groups SET last_seen=last_seen-61; UPDATE visitor_hourly SET slot=slot-1');
  await get();rows=query('SELECT * FROM visitor_daily');assert.equal(rows[0].visits,2);assert.equal(rows[0].repeat_visitors,1);
  await get({'CF-Connecting-IP':'192.0.2.101'});rows=query('SELECT * FROM visitor_daily');assert.equal(rows[0].estimated_visitors,2);
  await get({'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1'});rows=query('SELECT * FROM visitor_daily');assert.equal(rows[0].estimated_visitors,3);
  assert.deepEqual(Object.keys(query('SELECT * FROM visitor_groups')[0]).sort(),['day','last_seen','requests','token','visits']);
  const before=rows[0].requests;
  await get({'Sec-GPC':'1'});await get({DNT:'1'});await get({'User-Agent':'Googlebot'});
  await fetch(endpoint+'/broken?date=2026-11-30&metrics=off',{headers});
  assert.equal(query('SELECT * FROM visitor_daily')[0].requests,before);
  const daily=query('SELECT * FROM visitor_daily')[0],hourly=query('SELECT SUM(visitors) v,MAX(visitors) mx,SUM(visits) vs,SUM(requests) r FROM visitor_hourly')[0];
  assert.equal(hourly.r,daily.requests);assert.equal(hourly.vs,daily.visits);
  assert(hourly.v>=daily.estimated_visitors);assert(hourly.mx<=daily.estimated_visitors);
  assert.deepEqual(Object.keys(query('SELECT * FROM visitor_hourly')[0]).sort(),['requests','slot','visitors','visits']);
});
test('daily keys and pseudonyms expire; only aggregate history remains',async()=>{
  query("INSERT INTO visitor_keys VALUES ('1999-01-01','old-key'); INSERT INTO visitor_groups(day,token,last_seen) VALUES ('1999-01-01','old-token',1)");
  await fetch(endpoint+'/broken?date=2026-11-30',{headers:{Origin:'https://eatplato.de','CF-Connecting-IP':'192.0.2.100'}});
  assert.equal(query("SELECT * FROM visitor_keys WHERE day='1999-01-01'").length,0);
  assert.equal(query("SELECT * FROM visitor_groups WHERE day='1999-01-01'").length,0);
  assert.equal(query("SELECT * FROM visitor_daily WHERE day='1999-01-01'").length,0);
});
test('private dashboard rejects unauthenticated requests and only returns aggregates',async()=>{
  const page=await fetch(endpoint+'/admin');assert.equal(page.status,200);assert.match(page.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);assert.equal(page.headers.get('Cache-Control'),'no-store');
  assert.equal((await fetch(endpoint+'/admin/stats')).status,401);
  assert.equal((await fetch(endpoint+'/admin/stats',{headers:{Authorization:'Bearer wrong-key'}})).status,401);
  const result=await fetch(endpoint+'/admin/stats?days=7',{headers:{Authorization:'Bearer local-test-key'}});
  assert.equal(result.status,200);const body=await result.json();assert.equal(body.days,7);assert(body.visitors.length>0);assert(body.hourly.length>0);assert.deepEqual(Object.keys(body.hourly[0]).sort(),['requests','slot','visitors','visits']);assert.doesNotMatch(JSON.stringify(body),/token|secret|192\.0/);
  assert.equal((await fetch(endpoint+'/admin/stats?days=1000',{headers:{Authorization:'Bearer local-test-key'}})).status,400);
});
