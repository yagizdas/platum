(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.PlatoPrivacy=api;api.init();}
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const KEY='plato-privacy-v1',MAX_AGE=180*24*60*60*1000;
  const TOKEN='482f582aea284a558d117db67e0bda5f';
  function storage(){try{return root.localStorage;}catch(_){return null;}}
  function readChoice(store=storage(),now=Date.now()){
    try{const v=JSON.parse(store.getItem(KEY));if(v?.version===1&&['granted','denied'].includes(v.analytics)&&Number.isFinite(v.at)&&v.at<=now&&now-v.at<MAX_AGE)return v.analytics;}catch(_){}
    return null;
  }
  function saveChoice(choice,store=storage(),now=Date.now()){
    if(!['granted','denied'].includes(choice))return false;
    try{store.setItem(KEY,JSON.stringify({version:1,analytics:choice,at:now}));return readChoice(store,now)===choice;}catch(_){return false;}
  }
  function loadAnalytics(){
    const d=root.document;if(readChoice()!=='granted'||!d.querySelector('[data-plato-analytics]')||d.getElementById('plato-analytics-script'))return;
    const s=d.createElement('script');s.id='plato-analytics-script';s.type='module';s.src='https://static.cloudflareinsights.com/beacon.min.js';s.dataset.cfBeacon=JSON.stringify({token:TOKEN});d.body.append(s);
  }
  function init(){
    const d=root.document,enabled=!!d.querySelector('[data-plato-analytics]');
    function reflect(){
      const choice=readChoice();
      for(const b of d.querySelectorAll('[data-analytics-choice]'))b.setAttribute('aria-pressed',String(choice===b.dataset.analyticsChoice));
      const status=d.getElementById('analytics-status');if(status)status.textContent=choice==='granted'?'Optional browser analytics allowed. You can change your choice here at any time.':choice==='denied'?'Optional browser analytics disabled. Aggregate service counts do not identify visitors.':'Optional browser analytics are off until you allow them. Aggregate service counts do not identify visitors.';
      if(choice)d.getElementById('privacy-banner')?.remove();
      const id=d.getElementById('report-device-id');if(id){try{id.textContent=storage()?.getItem('mensa-device-id')||'No report identifier stored on this device.';}catch(_){id.textContent='Browser storage is unavailable.';}}
    }
    function choose(choice){
      if(!saveChoice(choice)){
        const status=d.getElementById('analytics-status')||d.getElementById('privacy-banner-status');
        if(status)status.textContent='Your browser could not save this choice. Optional analytics will remain off.';return;
      }
      reflect();if(choice==='granted')loadAnalytics();
    }
    if(enabled&&!readChoice()){
      const banner=d.createElement('aside');banner.id='privacy-banner';banner.className='privacy-banner';banner.setAttribute('aria-label','Optional analytics');
      const link=d.querySelector('a.legal-link');
      const p=d.createElement('p');p.textContent='Allow optional analytics to help improve Plato? Your meals work either way. ';
      const a=d.createElement('a');a.href=link?.href||'./assets/legal/';a.textContent='Privacy & choices';p.append(a);banner.append(p);
      const actions=d.createElement('div');actions.className='privacy-banner-actions';
      for(const [choice,text]of [['denied','Decline'],['granted','Allow analytics']]){const b=d.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',()=>choose(choice));actions.append(b);}banner.append(actions);
      const status=d.createElement('p');status.id='privacy-banner-status';status.setAttribute('role','status');banner.append(status);d.body.append(banner);
    }
    for(const b of d.querySelectorAll('[data-analytics-choice]'))b.addEventListener('click',()=>choose(b.dataset.analyticsChoice));
    d.getElementById('clear-saved-settings')?.addEventListener('click',()=>{
      try{
        const store=storage(),keys=[];for(let i=0;i<store.length;i++){const key=store.key(i);if(['mensa-plate','mensa-campus','plato-targets-v1','mensa-device-id','plato-visit-count','plato-ios-install-dismissed'].includes(key)||key?.startsWith('mensa-hidden-plates'))keys.push(key);}keys.forEach(key=>store.removeItem(key));
        d.getElementById('settings-status').textContent='Saved preferences and the local report identifier were cleared. Submitted reports are not deleted by this button.';
      }catch(_){d.getElementById('settings-status').textContent='Your browser could not clear these settings. You can remove site data in your browser settings.';}
      reflect();
    });
    root.addEventListener('storage',event=>{
      if(event.key!==KEY&&event.key!==null)return;
      if(enabled&&readChoice()!=='granted'&&d.getElementById('plato-analytics-script')){root.location.reload();return;}
      reflect();if(enabled&&!readChoice())root.location.reload();else if(enabled)loadAnalytics();
    });
    reflect();loadAnalytics();
  }
  return {KEY,MAX_AGE,readChoice,saveChoice,init};
});
