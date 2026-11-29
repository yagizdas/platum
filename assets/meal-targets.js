(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.PlateTargets=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const GOALS=['bulk','cut','budget'],PROFILES=['all','vegan','vegetarian','no_pork','no_beef','no_pork_beef'];
  const FIELDS=['maxPrice','minProtein','minKcal','maxKcal'];
  const CONTROL_RANGES={
    maxPrice:{min:1,max:12,step:.5,default:7},
    minProtein:{min:10,max:100,step:5,default:40},
    minKcal:{min:300,max:1500,step:100,default:500},
    maxKcal:{min:300,max:1500,step:100,default:1000}
  };
  function controlBounds(key,limits={}){
    const r=CONTROL_RANGES[key];if(!r)throw Error('Invalid target control.');
    return {min:key==='maxKcal'&&limits.minKcal!=null?Math.max(r.min,Math.min(r.max,limits.minKcal)):r.min,
      max:key==='minKcal'&&limits.maxKcal!=null?Math.min(r.max,Math.max(r.min,limits.maxKcal)):r.max,step:r.step};
  }
  function controlValue(key,value,limits={}){
    if(value==null||value==='')return null;
    const n=Number(value);if(!Number.isFinite(n))throw Error('Enter a valid target.');
    const r=controlBounds(key,limits),base=CONTROL_RANGES[key].min;
    return Number(Math.max(r.min,Math.min(r.max,base+Math.round((Math.max(r.min,Math.min(r.max,n))-base)/r.step)*r.step)).toFixed(2));
  }
  function normalize(input={}){
    const out={};for(const k of FIELDS){const v=input[k];out[k]=v==null||v===''?null:Number(v);if(out[k]!==null&&(!Number.isFinite(out[k])||out[k]<0))throw Error('Targets must be zero or a positive number.');}
    if(out.maxPrice!==null&&Math.abs(out.maxPrice*100-Math.round(out.maxPrice*100))>1e-6)throw Error('Enter the price to the nearest cent.');
    if(out.minKcal!==null&&out.maxKcal!==null&&out.minKcal>out.maxKcal)throw Error('Minimum calories must not exceed maximum calories.');return out;
  }
  const active=limits=>FIELDS.some(k=>limits[k]!=null);
  function fits(t,l){return (l.maxPrice==null||t.price_cents<=Math.round(l.maxPrice*100))&&(l.minProtein==null||t.protein_g+1e-8>=l.minProtein)&&(l.minKcal==null||t.kcal+1e-8>=l.minKcal)&&(l.maxKcal==null||t.kcal<=l.maxKcal+1e-8);}
  function validate(c,context){
    if(!c||c.schema_version!==1||!/^\d{4}-\d{2}-\d{2}$/.test(c.date)||!['arcisstr','garching'].includes(c.campus)||!Array.isArray(c.portions)||!Array.isArray(c.candidates)||c.candidates.length>200000||JSON.stringify(c.profiles)!==JSON.stringify(PROFILES))throw Error('Invalid target-search data.');
    if(context&&(c.date!==context.date||c.campus!==context.campus||c.dataset_id!==context.dataset_id))throw Error('The target-search data does not match this menu. Reload the menu and try again.');
    if(!c.policy||c.policy.bulk!==.5||c.policy.cut!==.8||c.policy.budget!==.8)throw Error('Invalid target-search policy.');
    for(const p of c.portions)if(!p||typeof p.id!=='string'||!Number.isFinite(p.price_cents)||!Number.isFinite(p.weight_g)||typeof p.name!=='string')throw Error('Invalid meal portion.');
    for(const r of c.candidates){if(!Array.isArray(r)||r.length!==12||!Array.isArray(r[0])||r[0].length<1||r[0].length>4||r[0].some(i=>!Number.isInteger(i)||!c.portions[i])||r.slice(1,8).some(n=>!Number.isFinite(n)||n<0)||r[7]>900||r.slice(8,11).some(n=>n!==null&&!Number.isFinite(n))||!Number.isInteger(r[11])||r[11]<1||r[11]>63)throw Error('Invalid meal combination.');}
    return c;
  }
  function lex(a,b){for(let i=0;i<Math.min(a.length,b.length);i++){if(Array.isArray(a[i])){const v=lex(a[i],b[i]);if(v)return v;}else if(a[i]!==b[i])return a[i]<b[i]?-1:1;}return a.length-b.length;}
  function weights(items){const groups={core:new Map(),side:new Map()};for(const i of items){const g=groups[i.role==='main'&&!i.standing?'core':'side'];g.set(i.id,Math.min(1,(g.get(i.id)||0)+Math.max(0,i.weight_g)/150));}return groups;}
  function similarity(a,b){let total=0,den=0;for(const [name,w]of [['core',.8],['side',.2]]){const x=a[name],y=b[name];if(!x.size&&!y.size)continue;let overlap=0,leftSize=0,rightSize=0;for(const [k,v]of x){leftSize+=v;overlap+=Math.min(v,y.get(k)||0);}for(const v of y.values())rightSize+=v;total+=w*(2*overlap/(leftSize+rightSize));den+=w;}return den?total/den:0;}
  function materialize(c,p,goal){const r=p.row;return {title:p.items.map(i=>(i.name_en||i.name).replace(/\s*\([^)]*\)/g,'').split(/\s+(?:with|on|served|in|made from)\s+/i)[0].trim()).join(' + '),reason:null,picked_by:'target_search',counter:null,counters:[],stations:c.campus==='garching'?[...new Set(p.items.map(i=>i.station))]:[],items:p.items,
      total:{price_cents:r[1],price_eur:r[1]/100,kcal:r[2]/100,protein_g:r[3]/100,fat_g:r[4]/100,carbs_g:r[5]/100,weight_g:r[6],non_soup_weight_g:r[7],soup_weight_g:r[6]-r[7]},score:{total:p.score},has_estimated_prices:p.items.some(i=>i.price_source==='config')};}
  function query(c,{goal='bulk',profile='all',limits={},excluded=()=>false}={}){
    if(!GOALS.includes(goal)||!PROFILES.includes(profile))throw Error('Invalid lunch context.');
    const l=normalize(limits),column=8+GOALS.indexOf(goal),mask=1<<PROFILES.indexOf(profile);const matches=[];
    for(const row of c.candidates){if(row[column]===null||!(row[11]&mask)||!fits({price_cents:row[1],kcal:row[2]/100,protein_g:row[3]/100},l))continue;
      const items=row[0].map(i=>c.portions[i]),ids=items.map(i=>i.id).sort(),key=ids.join('|');if(excluded(key))continue;
      matches.push({row,items,ids,key,tie:items.map(i=>[i.id,i.count]).sort(lex),score:row[column]});}
    matches.sort((a,b)=>b.score-a.score||a.row[1]-b.row[1]||(goal==='bulk'?lex(a.ids,b.ids):0)||lex(a.tie,b.tie));
    // Constraints precede portion selection and the top-100 MMR pool.
    const seen=new Set(),distinct=[];for(const p of matches){if(seen.has(p.key))continue;seen.add(p.key);distinct.push(p);}
    const pool=distinct.slice(0,100);if(!pool.length)return {state:'unavailable',plates:[],match_count:0,portion_count:matches.length,message:c.message||'No lunch combinations match your targets. Adjust a limit or reset your targets.'};
    const best=pool[0].score,scale=Math.max(1,best-pool.at(-1).score),lambda=c.policy[goal],chosen=[],chosenSet=new Set();for(const p of pool)p.weights=weights(p.items);
    for(let pick=0;pick<Math.min(5,pool.length);pick++){
      const evaluated=[];for(let i=0;i<pool.length;i++){if(chosenSet.has(i))continue;const quality=Math.max(0,1-(best-pool[i].score)/scale),maxSim=chosen.length?Math.max(...chosen.map(j=>similarity(pool[i].weights,pool[j].weights))):0;evaluated.push({i,quality,value:lambda*quality-(1-lambda)*maxSim});}
      evaluated.sort((a,b)=>b.value-a.value||b.quality-a.quality||a.i-b.i);const i=pick===0?0:evaluated[0].i;chosen.push(i);chosenSet.add(i);
    }
    return {state:'ready',plates:chosen.map(i=>materialize(c,pool[i],goal)),match_count:distinct.length,portion_count:matches.length,message:''};
  }
  function controls({getContext,onUpdate,fetcher=globalThis.fetch,storage}){
    const $=id=>document.getElementById(id);
    let saved={};try{storage=storage||globalThis.localStorage;saved=JSON.parse(storage.getItem('plato-targets-v1')||'{}');}catch(_){}
    const values={};for(const goal of GOALS){try{const l=normalize(saved[goal]);for(const k of FIELDS)l[k]=controlValue(k,l[k]);values[goal]=normalize(l);}catch(_){values[goal]=normalize();}}
    const groups={maxPrice:['maxPrice'],minProtein:['minProtein'],calories:['minKcal','maxKcal']};
    const groupFor=k=>k==='minKcal'||k==='maxKcal'?'calories':k;
    const completeCalories=l=>{if(l.minKcal!=null||l.maxKcal!=null){l.minKcal??=CONTROL_RANGES.minKcal.min;l.maxKcal??=CONTROL_RANGES.maxKcal.max;}return l;};
    const requests=new Map();let revision=0,result=null,error='',invalidLimits=false,busy=false,draft=null,contextKey='';
    const context=()=>getContext(),goal=()=>context()?.goal||'bulk',raw=()=>values[goal()],hasLimits=()=>active(raw());
    function persist(){try{const good={};for(const g of GOALS)good[g]=normalize(values[g]);storage.setItem('plato-targets-v1',JSON.stringify(good));}catch(_){} }
    function summary(){const l=raw(),parts=[];if(l.maxPrice!=null)parts.push('≤ €'+Number(l.maxPrice).toFixed(2));if(l.minProtein!=null)parts.push('≥ '+l.minProtein+' g protein');if(l.minKcal!=null&&l.maxKcal!=null)parts.push(l.minKcal+'–'+l.maxKcal+' kcal');else if(l.minKcal!=null)parts.push('≥ '+l.minKcal+' kcal');else if(l.maxKcal!=null)parts.push('≤ '+l.maxKcal+' kcal');return parts.join(' · ');}
    function reflect(){
      const editing=draft||raw();
      $('targets-summary').textContent=summary();$('targets-reset').hidden=!hasLimits();
      for(const [group,keys]of Object.entries(groups)){
        const checked=keys.some(k=>editing[k]!=null);
        $('target-'+group+'-enabled').checked=checked;
        $('target-'+group+'-editor').hidden=!checked;
        $('target-'+group+'-mode').textContent=checked?'On':'No limit';
      }
      for(const k of FIELDS){
        const checked=groups[groupFor(k)].some(key=>editing[key]!=null),n=$('target-'+k),r=$('target-'+k+'-range'),bounds=controlBounds(k,editing),full=CONTROL_RANGES[k];
        n.disabled=r.disabled=!checked;n.min=bounds.min;n.max=bounds.max;n.step=bounds.step;
        // Both calorie handles share a fixed scale; effective bounds prevent crossing.
        r.min=full.min;r.max=full.max;r.step=full.step;
        const v=editing[k]??controlValue(k,full.default,editing);
        n.value=k==='maxPrice'?Number(v).toFixed(2):v;r.value=v;
        n.setAttribute('aria-invalid',String(invalidLimits&&checked));
        r.setAttribute('aria-valuemin',bounds.min);r.setAttribute('aria-valuemax',bounds.max);
        r.setAttribute('aria-valuetext',k==='maxPrice'?'€'+Number(v).toFixed(2)+' maximum':v+(k==='minProtein'?' grams minimum':' kilocalories '+(k==='minKcal'?'minimum':'maximum')));
      }
      const percent=k=>{const r=CONTROL_RANGES[k];return (Number($('target-'+k+'-range').value)-r.min)/(r.max-r.min)*100;};
      for(const group of Object.keys(groups)){
        const slider=$('target-'+group+'-slider');
        slider.style.setProperty('--range-start',(group==='maxPrice'?0:percent(group==='calories'?'minKcal':'minProtein'))+'%');
        slider.style.setProperty('--range-end',(group==='minProtein'?100:percent(group==='calories'?'maxKcal':'maxPrice'))+'%');
      }
      $('target-minKcal-range').style.zIndex=Number($('target-minKcal-range').value)===CONTROL_RANGES.minKcal.max?'3':'1';
      $('targets-panel').setAttribute('aria-busy',String(busy));
      $('targets-status').textContent=error||(busy?'Updating lunches…':result?.state==='unavailable'?result.message:'');$('targets-status').hidden=!$('targets-status').textContent;
      $('targets-retry').hidden=!error||invalidLimits||!context()?.dataset_id;
    }
    function notify(){if(hasLimits())onUpdate();}
    async function run(initialNotify=true){
      const token=++revision,c=context(),had=hasLimits();result=null;error='';invalidLimits=false;busy=false;
      try{normalize(raw());}catch(e){invalidLimits=true;error=e.message;result={state:'unavailable',plates:[],message:error};reflect();if(initialNotify)onUpdate();return;}
      if(!c?.date||!had){reflect();if(initialNotify)onUpdate();return;}
      if(!c.dataset_id){error='Target search is not available for this menu yet.';result={state:'unavailable',plates:[],message:error};reflect();if(initialNotify)onUpdate();return;}
      busy=true;reflect();if(initialNotify)onUpdate();
      const key=c.campus+':'+c.date+':'+c.dataset_id;
      try{
        if(!requests.has(key))requests.set(key,fetcher(c.url,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('Could not load lunch alternatives. Please retry.');return r.json();}).then(v=>validate(v,c)).catch(e=>{requests.delete(key);throw e;}));
        const catalog=await requests.get(key);if(token!==revision)return;
        result=query(catalog,{goal:c.goal,profile:c.profile,limits:raw(),excluded:c.excluded});
      }catch(e){if(token!==revision)return;error=e instanceof TypeError?'Could not load lunch alternatives. Please retry.':e.message;result={state:'unavailable',plates:[],message:error};}
      if(token!==revision)return;busy=false;reflect();notify();
    }
    // Controls edit only a draft. Fetching, ranking and persistence happen on Apply.
    for(const [group,keys]of Object.entries(groups)){
      $('target-'+group+'-enabled').addEventListener('change',e=>{if(!draft)return;for(const k of keys)draft[k]=e.target.checked?controlValue(k,CONTROL_RANGES[k].default,draft):null;reflect();});
      const slider=$('target-'+group+'-slider');let dragging=null;
      const position=e=>{const rect=slider.getBoundingClientRect(),r=CONTROL_RANGES[keys[0]],fraction=Math.max(0,Math.min(1,(e.clientX-rect.left-12)/(rect.width-24)));return r.min+fraction*(r.max-r.min);};
      const move=e=>{if(!draft||!dragging)return;draft[dragging.key]=controlValue(dragging.key,position(e),draft);reflect();};
      slider.addEventListener('pointerdown',e=>{
        if(!draft||!keys.some(k=>draft[k]!=null)||e.target.tagName==='INPUT'||e.button!==0)return;
        e.preventDefault();const value=position(e),key=keys.length===1?keys[0]:Math.abs(value-draft.minKcal)<Math.abs(value-draft.maxKcal)?'minKcal':value<draft.minKcal?'minKcal':'maxKcal';
        dragging={key,id:e.pointerId};slider.setPointerCapture(e.pointerId);$('target-'+key+'-range').focus({preventScroll:true});move(e);
      });
      slider.addEventListener('pointermove',e=>{if(dragging?.id===e.pointerId)move(e);});
      const stop=e=>{if(dragging?.id===e.pointerId)dragging=null;};
      slider.addEventListener('pointerup',stop);slider.addEventListener('pointercancel',stop);slider.addEventListener('lostpointercapture',stop);
    }
    for(const k of FIELDS){
      const edit=e=>{if(!draft)return;completeCalories(draft);draft[k]=controlValue(k,e.target.value,draft)??(k==='minKcal'?CONTROL_RANGES[k].min:k==='maxKcal'?CONTROL_RANGES[k].max:null);reflect();};
      $('target-'+k).addEventListener('change',edit);
      $('target-'+k).addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur();}});
      const range=$('target-'+k+'-range');range.addEventListener('input',edit);range.addEventListener('change',edit);
    }
    const panel=$('targets-panel');
    function dismiss(){draft=null;panel.close();reflect();}
    $('targets-toggle').addEventListener('click',()=>{draft=completeCalories({...raw()});reflect();panel.showModal();});
    $('targets-cancel').addEventListener('click',dismiss);
    $('targets-close').addEventListener('click',dismiss);
    panel.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
    panel.addEventListener('close',()=>{draft=null;reflect();});
    let backdropDown=false;
    const outside=e=>{const r=panel.getBoundingClientRect();return e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom;};
    panel.addEventListener('pointerdown',e=>{backdropDown=e.target===panel&&outside(e);});
    panel.addEventListener('click',e=>{if(backdropDown&&e.target===panel&&outside(e))dismiss();backdropDown=false;});
    $('targets-form').addEventListener('submit',e=>{
      e.preventDefault();if(!draft)return;
      const next=normalize(draft),changed=FIELDS.some(k=>next[k]!==raw()[k]);
      values[goal()]=next;dismiss();
      if(changed){persist();run();}
    });
    $('targets-reset').addEventListener('click',()=>{values[goal()]=normalize();persist();run();});
    $('targets-retry').addEventListener('click',()=>run());
    function contextChanged(){const c=context(),key=c?`${c.campus}:${c.date}:${c.dataset_id}:${c.goal}:${c.profile}`:'';if(key===contextKey)return;contextKey=key;if(panel.open)dismiss();run(false);}
    reflect();return {contextChanged,refresh:()=>run(),hasLimits,limits:()=>normalize(raw()),variant:()=>hasLimits()?(result||{state:'unavailable',plates:[],message:busy?'Finding lunches for your targets…':'Adjust your targets or reset them.'}):null,
      canAdd:t=>{try{const l=normalize(raw());return (l.maxPrice==null||t.price_cents<=Math.round(l.maxPrice*100))&&(l.maxKcal==null||t.kcal<=l.maxKcal+1e-8);}catch(_){return false;}}};
  }
  return {GOALS,PROFILES,FIELDS,CONTROL_RANGES,controlBounds,controlValue,normalize,active,fits,validate,query,similarity,controls};
});
