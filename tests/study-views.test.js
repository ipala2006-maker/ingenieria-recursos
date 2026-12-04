const test = require('node:test');
const assert = require('node:assert/strict');
const views = require('../shared/study-views');
const timetable = require('../shared/timetable');

test('planner uses the existing timetable rules and exports a local recurring calendar',()=>{
  const now=new Date(2026,10,13,11,30);
  const dates=views.week(now).map(timetable.dateKey);
  assert.deepEqual(dates,['2026-11-09','2026-11-10','2026-11-11','2026-11-12','2026-11-13','2026-11-14','2026-11-15']);
  const item={...views.example[0],id:'custom',title:'Álgebra, Física; Práctica\r\nATTENDEE:otra'+ 'á'.repeat(70)};
  assert.equal(timetable.overlaps(views.example,item)[0].id,'analysis');
  const calendar=views.ics([item],now,()=> 'fixture');
  assert.match(calendar,/DTSTART:20261109T080000\r\nDTEND:20261109T100000\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE/);
  assert.match(calendar,/SUMMARY:Álgebra\\, Física\\; Práctica\\nATTENDEE:/);
  assert.doesNotMatch(calendar,/\r\nATTENDEE:/);
  assert.ok(calendar.split('\r\n').every(line=>Buffer.byteLength(line)<=75));
});

test('agenda projection combines existing data without retaining notes, links or contact fields',()=>{
  const dates=views.week(new Date(2026,10,13));
  const input={title:'Parcial',date:'2026-11-09',done:true,horaInicio:'11:00',note:'Privado',email:'private@example.test'};
  const data=views.agenda([input,{title:'Sin fecha'}],views.example,[{...input,title:'Compartida',horaInicio:'12:00'}],dates);
  assert.deepEqual(data.get(input.date).map(({title,label})=>[title,label]),[
    ['Análisis Matemático','Horario fijo'],['Parcial','Completada'],['Compartida','Cátedra'],['Repaso de ejercicios','Horario fijo']
  ]);
  assert.doesNotMatch(JSON.stringify([...data]),/Privado|private@example/);
  assert.equal(input.note,'Privado');
});

test('reports read only the requested dates and reject invalid stored minute values',()=>{
  const now=new Date(2026,10,13);
  const rows=views.progress({days:{'2026-11-11':-8,'2026-11-12':'100','2026-11-13':65}},7,now);
  assert.equal(rows.length,7);
  assert.deepEqual(rows.slice(-3).map(row=>row.minutes),[0,0,65]);
  assert.equal(views.duration(rows.at(-1).minutes),'1 h 5 min');
});

test('public planner calculates an actual weekly load without counting overlaps twice',()=>{
  const sample=views.summary(views.example);
  assert.equal(sample.minutes,660);assert.equal(sample.days,5);assert.equal(sample.activities,4);
  assert.equal(sample.overlap,0);assert.equal(sample.conflicts.length,0);
  const item={...views.example[0],days:[1],start:'08:00',end:'10:00'};
  const result=views.summary([item,{...item,id:'b',start:'09:00',end:'11:00'},{...item,id:'c',start:'09:15',end:'09:45'}]);
  assert.equal(result.minutes,180,'three overlapping activities reserve three clock hours, not their sum');
  assert.equal(result.overlap,60,'triple overlaps still count each conflicting minute once');
  assert.equal(result.conflicts.length,3);assert.equal(result.days,1);
  assert.deepEqual(result.conflicts[0],{day:1,titles:['Análisis Matemático','Análisis Matemático'],start:'09:00',end:'10:00'});
  assert.equal(item.start,'08:00','calculations never alter a saved schedule');
});

test('adjacent classes and an empty timetable do not create false overlaps',()=>{
  const item={...views.example[0],days:[1]};
  const result=views.summary([item,{...item,id:'next',start:'10:00',end:'11:00'}]);
  assert.equal(result.minutes,180);assert.equal(result.conflicts.length,0);assert.equal(result.overlap,0);
  assert.equal(views.summary([]).minutes,0);assert.equal(views.summary([]).days,0);
  assert.equal(views.summary([{title:'invalid'}]).activities,0);
});

test('semester exports start on a matching day in the selected range and stop inclusively',()=>{
  const period={startDate:'2026-11-10',endDate:'2026-11-20'};
  const result=views.ics([views.example[0]],new Date(2026,10,13),()=> 'fixture',period);
  assert.match(result,/DTSTART:20261111T080000/,'start midweek rather than before the semester');
  assert.match(result,/RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261120T235959/);
  const lastDay=views.ics([views.example[0]],new Date(),()=> 'fixture',{startDate:'2026-11-11',endDate:'2026-11-11'});
  assert.match(lastDay,/DTSTART:20261111T080000/);assert.match(lastDay,/UNTIL=20261111T235959/);
  assert.doesNotMatch(views.ics([views.example[0]],new Date(),()=> 'fixture',{startDate:'2026-11-12',endDate:'2026-11-13'}),/BEGIN:VEVENT/);
  const limited=views.ics([{...views.example[0],startDate:'2026-11-16',endDate:'2026-11-18'}],new Date(),()=> 'fixture',period);
  assert.match(limited,/DTSTART:20261116T080000/);assert.match(limited,/UNTIL=20261118T235959/);
});

test('semester exports reject nonexistent or inverted dates rather than creating an endless recurrence',()=>{
  for(const period of [{startDate:'2026-02-30',endDate:'2026-03-10'},{startDate:'2026-11-20',endDate:'2026-11-10'},{startDate:'2026-11-10'}]){
    assert.throws(()=>views.ics(views.example,new Date(),()=> 'fixture',period),/INVALID_PERIOD/);
  }
});
