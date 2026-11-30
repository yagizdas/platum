export const utcDay=now=>now.toISOString().slice(0,10);

// Discard address detail before constructing a daily pseudonym. No raw address is stored.
export function networkPrefix(ip) {
  if(typeof ip!=='string'||ip.length>64)return null;
  if(/^\d+\.\d+\.\d+\.\d+$/.test(ip)){
    const p=ip.split('.').map(Number);return p.every(n=>n<=255)?p.slice(0,3).join('.')+'.0/24':null;
  }
  try{
    const normalized=new URL('http://['+ip+']/').hostname.slice(1,-1);
    const halves=normalized.split('::'),left=halves[0]?halves[0].split(':'):[],right=halves[1]?halves[1].split(':'):[];
    const parts=halves.length===2?[...left,...Array(8-left.length-right.length).fill('0'),...right]:left;
    if(parts.length!==8)return null;
    // IPv4-mapped IPv6 uses the same IPv4 /24 group.
    if(parts.slice(0,5).every(p=>parseInt(p,16)===0)&&parseInt(parts[5],16)===65535){
      const a=parseInt(parts[6],16),b=parseInt(parts[7],16);return `${a>>8}.${a&255}.${b>>8}.0/24`;
    }
    return parts.slice(0,3).map(p=>parseInt(p,16).toString(16)).join(':')+'::/48';
  }catch(_){return null;}
}

export function browserGroup(ua='') {
  const browser=/Edg\//.test(ua)?'Edge':/Firefox\//.test(ua)?'Firefox':/(Chrome|CriOS)\//.test(ua)?'Chrome':/Safari\//.test(ua)?'Safari':'Other';
  const os=/Android/.test(ua)?'Android':/iPhone|iPad/.test(ua)?'iOS':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'Mac':/Linux/.test(ua)?'Linux':'Other';
  return browser+'/'+os;
}

export function eligibleVisitorRequest(request) {
  const url=new URL(request.url),origin=request.headers.get('Origin');
  if(url.searchParams.get('metrics')==='off'||request.headers.get('DNT')==='1'||request.headers.get('Sec-GPC')==='1')return false;
  // Count production picker use only, excluding staging and non-browser API clients.
  if(!['https://eatplato.de','https://www.eatplato.de'].includes(origin))return false;
  if(/bot|crawler|spider|headless|preview|slurp/i.test(request.headers.get('User-Agent')||''))return false;
  return true;
}

export async function dailyToken(secret,day,prefix,group) {
  const encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signed=await crypto.subtle.sign('HMAC',key,encoder.encode(JSON.stringify(['eatplato.de',day,prefix,group])));
  return [...new Uint8Array(signed)].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export async function purgeVisitors(db,now=new Date()) {
  const day=utcDay(now),cutoff=new Date(now);cutoff.setUTCDate(cutoff.getUTCDate()-89);
  await db.batch([
    db.prepare('DELETE FROM visitor_groups WHERE day < ?').bind(day),
    db.prepare('DELETE FROM visitor_keys WHERE day < ?').bind(day),
    db.prepare('DELETE FROM visitor_daily WHERE day < ?').bind(utcDay(cutoff))
  ]);
}

export async function recordVisitor(db,request,now=new Date()) {
  if(!eligibleVisitorRequest(request))return;
  // Only Cloudflare's trusted connecting address; never a caller-supplied forwarded-for chain.
  const prefix=networkPrefix(request.headers.get('CF-Connecting-IP'));
  if(!prefix)return;
  const day=utcDay(now),minute=Math.floor(now.getTime()/60000);
  await purgeVisitors(db,now);
  await db.prepare('INSERT OR IGNORE INTO visitor_keys(day,secret) VALUES (?,?)').bind(day,crypto.randomUUID()+crypto.randomUUID()).run();
  const key=await db.prepare('SELECT secret FROM visitor_keys WHERE day=?').bind(day).first();
  const token=await dailyToken(key.secret,day,prefix,browserGroup(request.headers.get('User-Agent')||''));
  await db.prepare(`INSERT INTO visitor_groups(day,token,last_seen) VALUES (?,?,?)
    ON CONFLICT(day,token) DO UPDATE SET requests=requests+1,
    visits=visits+CASE WHEN excluded.last_seen-last_seen>=30 THEN 1 ELSE 0 END,
    last_seen=MAX(last_seen,excluded.last_seen)`).bind(day,token,minute).run();
}
