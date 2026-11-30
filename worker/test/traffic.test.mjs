import {test} from 'node:test';
import assert from 'node:assert/strict';
import {berlinDay,retentionStart,countTraffic,queueTraffic} from '../src/traffic.js';
import {pageBucket} from '../src/edge.js';

test('daily buckets use Berlin time including DST; retain exactly 90 calendar days',()=>{
  assert.equal(berlinDay(new Date('2026-11-30T23:30:00Z')),'2026-12-01');
  assert.equal(berlinDay(new Date('2026-06-30T22:30:00Z')),'2026-07-01');
  assert.equal(retentionStart(new Date('2026-11-30T23:30:00Z')),'2026-09-03');
});

test('only four aggregate buckets can reach storage; values contain no request data',async()=>{
  const queries=[];
  const db={prepare(sql){return {bind(...values){queries.push({sql,values});return this;}};},async batch(statements){assert.equal(statements.length,2);}};
  await countTraffic(db,'availability_requests','garching',new Date('2026-11-30T12:00Z'));
  assert.deepEqual(queries.map(q=>q.values),[['2026-11-30','availability_requests','garching'],['2026-09-02']]);
  await assert.rejects(countTraffic(db,'users','device-id'));
  await assert.rejects(countTraffic(db,'page_requests','/menu?email=private'));
  assert.equal(queries.length,2);
});

test('analytics failures are isolated from service delivery',async()=>{
  let pending;
  queueTraffic({waitUntil(p){pending=p;}},{prepare(){throw Error('DB down');}},'page_requests','menu');
  await assert.doesNotReject(pending);
});

test('edge counts only successful production navigations, never staging, assets or preloads',()=>{
  const response=new Response('',{headers:{'Content-Type':'text/html; charset=utf-8'}});
  const request=(path,headers={},method='GET')=>new Request('https://eatplato.de'+path,{method,headers:{'Sec-Fetch-Mode':'navigate',...headers}});
  assert.equal(pageBucket(request('/menu?private=value',{Cookie:'private=secret','User-Agent':'private','CF-Connecting-IP':'192.0.2.1'}),response),'menu');
  assert.equal(pageBucket(request('/'),response),'landing');
  assert.equal(pageBucket(request('/menu',{'Sec-Fetch-Mode':'cors'}),response),null);
  for(const path of ['/staging/','/staging/menu','/assets/legal/','/data/today.json','/unknown'])assert.equal(pageBucket(request(path),response),null);
  assert.equal(pageBucket(request('/menu',{Purpose:'prefetch'}),response),null);
  assert.equal(pageBucket(request('/menu',{'Sec-Purpose':'prefetch;prerender'}),response),null);
  assert.equal(pageBucket(request('/menu',{},'HEAD'),response),null);
  assert.equal(pageBucket(request('/menu'),new Response('',{status:404,headers:{'Content-Type':'text/html'}})),null);
  assert.equal(pageBucket(new Request('https://yagizdas.github.io/',{headers:{'Sec-Fetch-Mode':'navigate'}}),response),null);
});
