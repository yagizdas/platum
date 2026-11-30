(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else {root.PlatoPrivacy=api;api.init();}
})(typeof globalThis!=='undefined'?globalThis:this,function(root){
  'use strict';
  const KEY='plato-metrics-opt-out';
  let memoryOptOut=false;
  function storage(){try{return root.localStorage;}catch(_){return null;}}
  function metricsOptOut(store=storage()){
    if(memoryOptOut||root.navigator?.globalPrivacyControl||root.navigator?.doNotTrack==='1')return true;
    try{return store?.getItem(KEY)==='1'||JSON.parse(store?.getItem('plato-privacy-v1')||'null')?.analytics==='denied';}catch(_){return false;}
  }
  function setMetricsOptOut(value,store=storage()){
    memoryOptOut=!!value;
    try{store.setItem(KEY,value?'1':'0');store.removeItem('plato-privacy-v1');return true;}catch(_){return false;}
  }
  function init(){
    const d=root.document;
    function reflect(){
      const off=metricsOptOut();
      for(const button of d.querySelectorAll('[data-metrics-opt-out]'))button.setAttribute('aria-pressed',String(off===(button.dataset.metricsOptOut==='true')));
      const status=d.getElementById('analytics-status');
      if(status)status.textContent=off?'Daily visitor estimation is disabled for this browser. Meal availability still works.':'Daily visitor estimation is enabled. No analytics cookies or persistent browser IDs are used.';
      const id=d.getElementById('report-device-id');if(id){try{id.textContent=storage()?.getItem('mensa-device-id')||'No report identifier stored on this device.';}catch(_){id.textContent='Browser storage is unavailable.';}}
    }
    for(const button of d.querySelectorAll('[data-metrics-opt-out]'))button.addEventListener('click',()=>{
      const saved=setMetricsOptOut(button.dataset.metricsOptOut==='true');reflect();
      if(!saved)d.getElementById('analytics-status').textContent+=' Your browser could not save this preference for later visits.';
    });
    d.getElementById('clear-saved-settings')?.addEventListener('click',()=>{
      try{
        const store=storage(),keys=[];for(let i=0;i<store.length;i++){const key=store.key(i);if(['mensa-plate','mensa-campus','plato-targets-v1','mensa-device-id','plato-visit-count','plato-ios-install-dismissed'].includes(key)||key?.startsWith('mensa-hidden-plates'))keys.push(key);}keys.forEach(key=>store.removeItem(key));
        d.getElementById('settings-status').textContent='Saved preferences and the local report identifier were cleared. Submitted reports are not deleted by this button.';
      }catch(_){d.getElementById('settings-status').textContent='Your browser could not clear these settings. You can remove site data in your browser settings.';}
      reflect();
    });
    root.addEventListener('storage',event=>{if(event.key===KEY||event.key==='plato-privacy-v1'||event.key===null)reflect();});
    reflect();
  }
  return {KEY,metricsOptOut,setMetricsOptOut,init};
});
