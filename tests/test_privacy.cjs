const {test}=require('node:test'),assert=require('node:assert/strict'),privacy=require('../assets/privacy.js');
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('analytics defaults off and choices expire after 180 days',()=>{
 const s=storage(),now=1_800_000_000_000;
 assert.equal(privacy.readChoice(s,now),null);assert.equal(privacy.saveChoice('granted',s,now),true);assert.equal(privacy.readChoice(s,now+1),'granted');
 assert.equal(privacy.readChoice(s,now+privacy.MAX_AGE),null);assert.equal(privacy.readChoice(s,now-1),null);
 assert.equal(privacy.saveChoice('denied',s,now),true);assert.equal(privacy.readChoice(s,now),'denied');
});
test('corrupt or unavailable storage never implies analytics consent',()=>{
 const s=storage();s.setItem(privacy.KEY,'bad JSON');assert.equal(privacy.readChoice(s),null);
 s.setItem(privacy.KEY,JSON.stringify({analytics:'granted',at:Date.now(),version:0}));assert.equal(privacy.readChoice(s),null);
 const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.equal(privacy.readChoice(blocked),null);assert.equal(privacy.saveChoice('granted',blocked),false);assert.equal(privacy.saveChoice('unexpected',s),false);
});
test('public pages gate analytics, expose legal notices and remove visit counting',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 for(const page of ['index.html','menu.html']){
  const html=read(page);assert.match(html,/class="legal-link" href="\.\/assets\/legal\/"/);assert.match(html,/assets\/privacy.js[^>]*data-plato-analytics/);assert.doesNotMatch(html,/src="https:\/\/static.cloudflareinsights.com/);
 }
 assert.doesNotMatch(read('pwa-install.js'),/localStorage\.setItem|showPrompt|plato-visit-count'\)\s*\|\|/);
 const legal=read('assets/legal/index.html');assert.doesNotMatch(legal,/data-operator-draft|data-retention-draft|operator named above|email in the Impressum/);
 assert.doesNotMatch(legal,/\bstaging\b|\bpreview\b|\bdraft\b/i);
});
