import {queueTraffic} from './traffic.js';

export function pageBucket(request,response) {
  if(request.method!=='GET'||response.status!==200||
     !response.headers.get('Content-Type')?.toLowerCase().includes('text/html')||
     request.headers.get('Sec-Fetch-Mode')!=='navigate'||
     request.headers.get('Purpose')==='prefetch'||request.headers.get('Sec-Purpose')?.includes('prefetch')) return null;
  const url=new URL(request.url);
  if(!['eatplato.de','www.eatplato.de'].includes(url.hostname)) return null;
  return ({'/':'landing','/index.html':'landing','/menu':'menu','/menu.html':'menu'})[url.pathname]||null;
}

// Deploy ONLY as a route in front of the existing GitHub Pages origin.
// A Custom Domain would replace that origin and is not interchangeable.
export default {
  async fetch(request,env,ctx) {
    const response=await fetch(request);
    const bucket=pageBucket(request,response);
    if(bucket) queueTraffic(ctx,env.DB,'page_requests',bucket);
    return response;
  }
};
