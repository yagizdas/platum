import html from './admin-page.js';
import {utcDay} from './visitors.js';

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
  const now=new Date(),cutoff=new Date(now);cutoff.setUTCDate(cutoff.getUTCDate()-days+1);
  try{
    const [visitors,availability]=await env.DB.batch([
      env.DB.prepare('SELECT day,estimated_visitors,visits,repeat_visitors,requests FROM visitor_daily WHERE day>=? ORDER BY day DESC').bind(utcDay(cutoff)),
      env.DB.prepare("SELECT day,bucket,requests FROM traffic_daily WHERE metric='availability_requests' AND day>=? ORDER BY day DESC,bucket").bind(utcDay(cutoff))
    ]);
    return Response.json({today:utcDay(now),days,visitors:visitors.results,availability:availability.results,updated_at:now.toISOString()},{headers});
  }catch(_){return Response.json({error:'Statistics are temporarily unavailable.'},{status:503,headers});}
}
