const {test}=require('node:test'),assert=require('node:assert/strict'),privacy=require('../assets/privacy.js');
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};};
test('visitor estimation needs no consent prompt; explicit opt-out persists',()=>{
 const s=storage();assert.equal(privacy.metricsOptOut(s),false);
 assert.equal(privacy.setMetricsOptOut(true,s),true);assert.equal(privacy.metricsOptOut(s),true);
 assert.equal(privacy.setMetricsOptOut(false,s),true);assert.equal(privacy.metricsOptOut(s),false);
});
test('previous declines remain respected; blocked storage can opt out in memory',()=>{
 const s=storage();s.setItem('plato-privacy-v1',JSON.stringify({analytics:'denied',version:1}));assert.equal(privacy.metricsOptOut(s),true);
 privacy.setMetricsOptOut(false,s);assert.equal(s.getItem('plato-privacy-v1'),null);
 const blocked={getItem(){throw Error('blocked');},setItem(){throw Error('blocked');}};
 assert.equal(privacy.setMetricsOptOut(true,blocked),false);assert.equal(privacy.metricsOptOut(blocked),true);
 privacy.setMetricsOptOut(false,s);
});
test('public pages load no analytics beacon or consent banner and explain daily estimates',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 for(const page of ['index.html','menu.html']){
  const html=read(page);assert.match(html,/class="legal-link" href="\.\/assets\/legal\/"/);assert.match(html,/assets\/privacy.js/);assert.doesNotMatch(html,/data-plato-analytics|static.cloudflareinsights.com/);
 }
 assert.doesNotMatch(read('assets/privacy.js'),/beacon|createElement\('script'\)|privacy-banner|fetch\(/);
 assert.doesNotMatch(read('pwa-install.js'),/localStorage\.setItem|showPrompt|plato-visit-count'\)\s*\|\|/);
 const legal=read('assets/legal/index.html');assert.match(legal,/daily visitor/i);assert.match(legal,/data-metrics-opt-out/);
 assert.doesNotMatch(legal,/\bstaging\b|\bpreview\b|\bdraft\b/i);
});
