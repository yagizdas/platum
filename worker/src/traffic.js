// Aggregate ordinary service requests, never identify or join visitors.
export function berlinDay(now=new Date()) {
  return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
}

// Berlin calendar day shifted by whole days (negative = earlier).
export function berlinDayOffset(now=new Date(),offset=0) {
  const day=new Date(berlinDay(now)+'T12:00:00Z');
  day.setUTCDate(day.getUTCDate()+offset);
  return day.toISOString().slice(0,10);
}

export function retentionStart(now=new Date()) {
  return berlinDayOffset(now,-89);
}

export async function purgeTraffic(db,now=new Date()) {
  await db.prepare('DELETE FROM traffic_daily WHERE day < ?').bind(retentionStart(now)).run();
}

export async function countTraffic(db,metric,bucket,now=new Date()) {
  if(!(metric==='availability_requests'&&['arcisstr','garching'].includes(bucket)) &&
     !(metric==='page_requests'&&['landing','menu'].includes(bucket))) throw new Error('Invalid traffic bucket');
  await db.batch([
    db.prepare(`INSERT INTO traffic_daily (day,metric,bucket,requests) VALUES (?,?,?,1)
      ON CONFLICT(day,metric,bucket) DO UPDATE SET requests=requests+1`).bind(berlinDay(now),metric,bucket),
    db.prepare('DELETE FROM traffic_daily WHERE day < ?').bind(retentionStart(now))
  ]);
}

// Never let unavailable statistics prevent delivery of the requested service.
export function queueTraffic(ctx,db,metric,bucket) {
  ctx.waitUntil(countTraffic(db,metric,bucket).catch(()=>{}));
}
