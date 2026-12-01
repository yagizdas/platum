import html from './admin-page.js';
import {berlinDay,berlinDayOffset} from './traffic.js';

async function authorized(request,env){
  const supplied=request.headers.get('Authorization')||'';
  if(!env.ANALYTICS_ADMIN_TOKEN||!supplied.startsWith('Bearer '))return false;
  const encoder=new TextEncoder(),digest=value=>crypto.subtle.digest('SHA-256',encoder.encode(value));
  const [a,b]=await Promise.all([digest(supplied.slice(7)),digest(env.ANALYTICS_ADMIN_TOKEN)]);
  const left=new Uint8Array(a),right=new Uint8Array(b);let diff=0;
  for(let i=0;i<left.length;i++)diff|=left[i]^right[i];return diff===0;
}

export async function adminResponse(request,env){
  const url=new URL(request.url);
  if(!['/admin','/admin/','/admin/stats'].includes(url.pathname))return null;
  const headers={'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'};
  if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers});
  if(url.pathname!=='/admin/stats'){
    const nonce=crypto.randomUUID();
    return new Response(html.replaceAll('__NONCE__',nonce),{headers:{...headers,'Content-Type':'text/html; charset=utf-8',
      'Content-Security-Policy':`default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; font-src https://eatplato.de; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`}});
  }
  if(!await authorized(request,env))return Response.json({error:'Enter a valid dashboard access key.'},{status:401,headers});
  const days=Number(url.searchParams.get('days')||30);
  if(![7,30,90].includes(days))return Response.json({error:'Invalid date range'},{status:400,headers});
  const now=new Date(),cutoff=berlinDayOffset(now,1-days);
  try{
    // Two hours of slack covers Berlin's UTC offset; the page buckets slots into Berlin days.
    const firstSlot=Date.parse(cutoff+'T00:00:00Z')/3600000-2;
    const [visitors,availability,hourly]=await env.DB.batch([
      env.DB.prepare('SELECT day,estimated_visitors,visits,repeat_visitors,requests FROM visitor_daily WHERE day>=? ORDER BY day DESC').bind(cutoff),
      env.DB.prepare("SELECT day,bucket,requests FROM traffic_daily WHERE metric='availability_requests' AND day>=? ORDER BY day DESC,bucket").bind(cutoff),
      env.DB.prepare('SELECT slot,visitors,visits,requests FROM visitor_hourly WHERE slot>=? ORDER BY slot').bind(firstSlot)
    ]);
    return Response.json({today:berlinDay(now),days,visitors:visitors.results,availability:availability.results,hourly:hourly.results,updated_at:now.toISOString()},{headers});
  }catch(_){return Response.json({error:'Statistics are temporarily unavailable.'},{status:503,headers});}
}
