import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeIp,dailyToken,eligibleVisitorRequest} from '../src/visitors.js';
import {berlinDay,berlinDayOffset} from '../src/traffic.js';

test('addresses are validated and equivalent spellings normalize consistently',()=>{
 assert.equal(normalizeIp('192.0.2.19'),'192.0.2.19');
 assert.equal(normalizeIp('2001:0db8:1234:abcd:0000:0000:0000:0001'),normalizeIp('2001:db8:1234:abcd::1'));
 assert.equal(normalizeIp('::ffff:192.0.2.19'),'192.0.2.19');
 for(const ip of ['',null,'999.0.0.1','garbage','192.0.2.1, 192.0.3.1'])assert.equal(normalizeIp(ip),null);
});
test('daily pseudonyms separate devices on one network and differ across days and keys',async()=>{
 const ua='Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari/604.1';
 const token=await dailyToken('random-key','2026-11-30','192.0.2.19',ua);
 assert.equal(token,await dailyToken('random-key','2026-11-30','192.0.2.19',ua));
 assert.notEqual(token,await dailyToken('random-key','2026-11-30','192.0.2.20',ua));
 assert.notEqual(token,await dailyToken('random-key','2026-11-30','192.0.2.19',ua.replace('18_1','18_2')));
 assert.notEqual(token,await dailyToken('other-key','2026-11-30','192.0.2.19',ua));
 assert.notEqual(token,await dailyToken('random-key','2026-12-01','192.0.2.19',ua));
 assert.match(token,/^[a-f0-9]{64}$/);
});
test('visitor days follow Berlin midnight, not UTC',()=>{
 assert.equal(berlinDay(new Date('2026-11-30T23:30:00Z')),'2026-12-01');
 assert.equal(berlinDayOffset(new Date('2026-12-01T10:00:00Z'),-29),'2026-11-02');
});
test('opt-outs, privacy signals, bots and non-production API clients are excluded',()=>{
 const request=(query='',headers={})=>new Request('https://api.example/broken?date=2026-11-30'+query,{headers:{Origin:'https://eatplato.de','User-Agent':'Mozilla/5.0 Chrome/130.0',...headers}});
 assert.equal(eligibleVisitorRequest(request()),true);
 assert.equal(eligibleVisitorRequest(request('&metrics=off')),false);
 for(const headers of [{DNT:'1'},{'Sec-GPC':'1'},{'User-Agent':'Googlebot'},{Origin:'https://yagizdas.github.io'},{Origin:'http://localhost:8000'}])assert.equal(eligibleVisitorRequest(request('',headers)),false);
});
