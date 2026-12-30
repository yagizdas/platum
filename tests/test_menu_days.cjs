const {test}=require('node:test');
const assert=require('node:assert/strict');
const {defaultMenuDay,menuDateLabel,closedUntil,winterClosure,weekendWait,validWeek}=require('../menu-days.js');
function index() {
  const dates=['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-13'];
  return {schema_version:2,generated_on:'2026-11-03',week_start:dates[0],valid_through:dates.at(-1),lunch_cutoff:'14:30',days:dates.map(date=>({date,state:'open',file:'data/days/'+date+'.json'}))};
}
test('menu date label merges the weekday and compact date',()=>{
  assert.equal(menuDateLabel('2026-11-20'),'Friday, 20 Nov');
});
for(const [label,now,date] of [
  ['Friday at eleven opens today','2026-11-06T10:00:00Z','2026-11-06'],
  ['Friday at fifteen opens Monday','2026-11-06T14:00:00Z','2026-11-09'],
  ['Saturday opens Monday','2026-11-07T10:00:00Z','2026-11-09'],
  ['cutoff is Berlin time','2026-11-06T13:30:00Z','2026-11-09']]) {
  test(label,()=>assert.equal(defaultMenuDay(index(),new Date(now)).date,date));
}
test('old generation date leaves a still-valid menu usable',()=>{
  const data=index(),now=new Date('2026-11-06T10:00:00Z');
  assert(validWeek(data,now));assert.equal(defaultMenuDay(data,now).date,'2026-11-06');
});
test('no default ever selects a past day, even in an expired index',()=>{
  const data=index(),now=new Date('2026-11-16T10:00:00Z');
  assert.equal(defaultMenuDay(data,now),undefined);assert.equal(validWeek(data,now),false);
  assert.equal(validWeek(data,now,'2026-11-02'),true);
  assert.equal(validWeek(data,now,'2026-10-30'),true); // explicit history can be outside the current strip
});
test('weekend before a week whose week_start is in the future selects Monday first',()=>{
  const dates=['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18'];
  const data={schema_version:2,generated_on:'2026-12-14',week_start:dates[0],valid_through:dates.at(-1),lunch_cutoff:'14:30',
    days:[...dates].reverse().map(date=>({date,state:'open',file:'data/days/'+date+'.json'}))};
  const saturday=new Date('2026-12-12T10:00:00Z');
  assert(validWeek(data,saturday));
  assert.equal(defaultMenuDay(data,saturday).date,'2026-12-14');
});
test('closed days are skipped and an exhausted week has no fallback meal',()=>{
  const data=index();data.days.find(d=>d.date==='2026-11-06').state='closed';
  assert.equal(defaultMenuDay(data,new Date('2026-11-06T10:00:00Z')).date,'2026-11-09');
  assert.equal(defaultMenuDay(data,new Date('2026-11-13T14:00:00Z')),undefined);
});
test('closed days identify the next reopening date',()=>{
  const data=index();data.days.find(d=>d.date==='2026-11-06').state='closed';
  assert.equal(closedUntil(data,'2026-11-06'),'2026-11-09');
  assert.equal(closedUntil(data,'2026-11-05'),null);
});
test('Friday cutoff has a short preparation state before the honest weekend state',()=>{
  assert.equal(weekendWait(new Date('2026-12-04T13:29:00Z')),null);
  assert.equal(weekendWait(new Date('2026-12-04T13:30:00Z')),'preparing');
  assert.equal(weekendWait(new Date('2026-12-05T13:29:00Z')),'preparing');
  assert.equal(weekendWait(new Date('2026-12-05T13:30:00Z')),'not-ready');
});
test('a weekend batch rolls the selector to the following Monday-Friday across months',()=>{
  const dates=['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04'];
  const batch={schema_version:2,week_start:dates[0],valid_through:dates.at(-1),days:dates.map(date=>({date,state:'open',file:'data/days/'+date+'.json'}))};
  assert(validWeek(batch,new Date('2026-11-28T10:00:00Z')));
  assert.equal(defaultMenuDay(batch,new Date('2026-11-28T10:00:00Z')).date,'2026-11-30');
  assert.equal(defaultMenuDay(batch,new Date('2026-12-02T10:00:00Z')).date,'2026-12-02');
  assert.deepEqual(batch.days.map(row=>menuDateLabel(row.date)),['Monday, 30 Nov','Tuesday, 1 Dec','Wednesday, 2 Dec','Thursday, 3 Dec','Friday, 4 Dec']);
});

test('Garching winter closure is explicit, campus scoped and expires on Berlin reopening day',()=>{
  assert.equal(winterClosure('garching',new Date('2026-12-23T22:59:59Z')),null);
  for(const instant of ['2026-12-23T23:00:00Z','2026-12-30T12:00:00Z','2027-01-06T22:59:59Z']) {
    const closure=winterClosure('garching',new Date(instant));
    assert.equal(closure.reopens,'2027-01-07');
    assert.match(closure.source,/wir-gehen-in-die-winterpause/);
  }
  assert.equal(winterClosure('garching',new Date('2027-01-06T23:00:00Z')),null);
  assert.equal(winterClosure('garching',new Date('2027-12-30T12:00:00Z')),null);
  assert.equal(winterClosure('arcisstr',new Date('2026-12-30T12:00:00Z')),null);
});
