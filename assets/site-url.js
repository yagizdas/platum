(function(root,factory){
  const cleanPath=factory();
  if(typeof module==='object'&&module.exports)module.exports=cleanPath;
  else {
    const url=new URL(root.location.href),path=cleanPath(url.pathname);
    if(path!==url.pathname){url.pathname=path;root.history.replaceState(root.history.state,'',url);}
  }
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  return path=>path.replace(/\/index(?:\.html)?$/, '/').replace(/\/menu\.html$/, '/menu');
});
