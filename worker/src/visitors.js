import {berlinDay,berlinDayOffset} from './traffic.js';

// Canonicalize the trusted connecting address so equivalent spellings hash alike. Never stored.
export function normalizeIp(ip) {
  if(typeof ip!=='string'||ip.length>64)return null;
  if(/^\d+\.\d+\.\d+\.\d+$/.test(ip)){
    const p=ip.split('.').map(Number);return p.every(n=>n<=255)?p.join('.'):null;
  }
  if(!ip.includes(':'))return null;
  try{
    const canonical=new URL('http://['+ip+']/').hostname.slice(1,-1);
    // IPv4-mapped IPv6 is the same client as its IPv4 form.
    const mapped=/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(canonical);
    if(mapped){const a=parseInt(mapped[1],16),b=parseInt(mapped[2],16);return `${a>>8}.${a&255}.${b>>8}.${b&255}`;}
    return canonical;
  }catch(_){return null;}
}

export function eligibleVisitorRequest(request) {
  const url=new URL(request.url),origin=request.headers.get('Origin');
  if(url.searchParams.get('metrics')==='off'||request.headers.get('DNT')==='1'||request.headers.get('Sec-GPC')==='1')return false;
  // Count production picker use only, excluding staging and non-browser API clients.
  if(!['https://eatplato.de','https://www.eatplato.de'].includes(origin))return false;
  if(/bot|crawler|spider|headless|preview|slurp/i.test(request.headers.get('User-Agent')||''))return false;
  return true;
}

// Site-scoped HMAC of day + full IP + full User-Agent under a random key that exists for one day only.
export async function dailyToken(secret,day,ip,userAgent) {
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signed=await crypto.subtle.sign('HMAC',key,encoder.encode(JSON.stringify(['eatplato.de',day,ip,userAgent])));
  return [...new Uint8Array(signed)].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export async function purgeVisitors(db,now=new Date()) {
  const day=berlinDay(now);
  await db.batch([
    db.prepare('DELETE FROM visitor_groups WHERE day < ?').bind(day),
    db.prepare('DELETE FROM visitor_keys WHERE day < ?').bind(day),
    db.prepare('DELETE FROM visitor_daily WHERE day < ?').bind(berlinDayOffset(now,-89)),
    db.prepare('DELETE FROM visitor_hourly WHERE slot < ?').bind(Math.floor(now.getTime()/3600000)-91*24)
  ]);
}

export async function recordVisitor(db,request,now=new Date()) {
  if(!eligibleVisitorRequest(request))return;
  // Only Cloudflare's trusted connecting address; never a caller-supplied forwarded-for chain.
  const ip=normalizeIp(request.headers.get('CF-Connecting-IP'));
  if(!ip)return;
  const userAgent=(request.headers.get('User-Agent')||'').slice(0,512);
  const day=berlinDay(now),minute=Math.floor(now.getTime()/60000);
  await purgeVisitors(db,now);
  await db.prepare('INSERT OR IGNORE INTO visitor_keys(day,secret) VALUES (?,?)').bind(day,crypto.randomUUID()+crypto.randomUUID()).run();
  const key=await db.prepare('SELECT secret FROM visitor_keys WHERE day=?').bind(day).first();
  const token=await dailyToken(key.secret,day,ip,userAgent);
  await db.prepare(`INSERT INTO visitor_groups(day,token,last_seen) VALUES (?,?,?)
    ON CONFLICT(day,token) DO UPDATE SET requests=requests+1,
    visits=visits+CASE WHEN excluded.last_seen-last_seen>=30 THEN 1 ELSE 0 END,
    last_seen=MAX(last_seen,excluded.last_seen)`).bind(day,token,minute).run();
}
