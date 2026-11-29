const {test}=require('node:test'),assert=require('node:assert/strict');
const cleanPath=require('../assets/site-url.js');
test('public entry URLs drop HTML filenames without losing deployment prefixes',()=>{
 for(const prefix of ['/','/staging/','/platum/staging/']){
  assert.equal(cleanPath(prefix+'index.html'),prefix);
  assert.equal(cleanPath(prefix+'index'),prefix);
  assert.equal(cleanPath(prefix+'menu.html'),prefix+'menu');
  assert.equal(cleanPath(prefix+'menu'),prefix+'menu');
  assert.equal(cleanPath(prefix),prefix);
 }
 assert.equal(cleanPath('/data/days/2026-12-03.json'),'/data/days/2026-12-03.json');
});
test('entry pages publish canonical URLs and link to the clean menu',()=>{
 const fs=require('node:fs'),path=require('node:path'),read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
 const home=read('index.html'),menu=read('menu.html');
 assert.match(home,/<link rel="canonical" href="https:\/\/eatplato.de\/">/);
 assert.match(menu,/<link rel="canonical" href="https:\/\/eatplato.de\/menu">/);
 assert.equal((home.match(/href="\.\/menu"/g)||[]).length,2);
 assert.doesNotMatch(home,/href="\.\/menu.html"|how-it-works|How it works/);
 for(const html of [home,menu])assert.match(html,/<script src="\.\/assets\/site-url.js"><\/script>/);
});
