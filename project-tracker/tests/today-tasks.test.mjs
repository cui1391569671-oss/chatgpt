import test from 'node:test';import assert from 'node:assert/strict';import {todayTasks} from '../today-tasks.mjs';import worker from './helpers/session-worker.mjs';
const date='2026-10-19';const state={workWorkspace:{tasks:[{id:'t',title:'今日待办',dueDate:date,done:false},{id:'done',title:'今日已完成',dueDate:date,done:true},{id:'other',title:'其他日期',dueDate:'2026-10-18'}],events:[{id:'repeat',title:'重复日程',start:'2026-10-15T09:00',end:'2026-10-15T10:00',recurrence:{frequency:'daily',weekdays:[],until:'2026-10-20'}},{id:'span',title:'跨日日程',start:'2026-10-18T23:00',end:'2026-10-20T01:00'}]},workspace:{tasks:[{id:'p',title:'私人待办',dueDate:date}],events:[]},data:[{id:'i',project:'项目A',task:'今天问题',plannedDate:date,status:'进行中'}],archive:[{id:'a',project:'项目A',task:'归档已完成',plannedDate:date,status:'已完成',done:true}]};
test('today aggregates calendar-visible issues, completed tasks, recurrence and multi-day events without scope leaks',()=>{const work=todayTasks(state,'work',date);assert.equal(work.date,date);assert.ok(!work.items.some(x=>x.title==='归档已完成'));assert.deepEqual(new Set(work.items.map(x=>x.title)),new Set(['今日待办','今日已完成','今天问题','重复日程','跨日日程']));assert.equal(work.items.find(x=>x.title==='今日已完成').done,true);assert.equal(work.items.find(x=>x.title==='重复日程').time,'09:00');assert.deepEqual(todayTasks(state,'personal',date).items.map(x=>x.title),['私人待办']);});
test('today endpoint requires authentication and an explicit valid scope',async()=>{const request=scope=>new Request('https://test.local/api/today-tasks'+(scope?'?scope='+scope:''));const env={TRACKER_USER:'u',TRACKER_PASSWORD:'p',DB:{prepare(){return {async first(){return {payload:JSON.stringify({...state,archive:state.archive,priorities:{},projects:[]}),version:1};}};}}};assert.equal((await worker.fetch(request('work'),env)).status,401);const invalid=request('bad');invalid.headers.set('Authorization','Basic '+btoa('u:p'));assert.equal((await worker.fetch(invalid,env)).status,400);const valid=request('work');valid.headers.set('Authorization','Basic '+btoa('u:p'));const r=await worker.fetch(valid,env);assert.equal(r.status,200);assert.match(r.headers.get('Cache-Control'),/no-store/);const data=await r.json();assert.match(data.date,/^\d{4}-\d{2}-\d{2}$/);});


test('today includes every overlapping DingTalk item with exclusive end boundaries and private isolation',()=>{
 const event=(id,start,end,allDay=false)=>({id,title:id,start,end,allDay,location:'会议室',detail:'说明'});
 const external=[event('morning',date+'T09:00',date+'T10:00'),event('span','2026-10-18T22:00',date+'T01:00'),event('all-day',date+'T00:00','2026-10-20T00:00',true),event('ended','2026-10-18T22:00',date+'T00:00'),event('tomorrow','2026-10-20T00:00','2026-10-20T01:00')];
 const rows=todayTasks(state,'work',date,external).items.filter(x=>x.source==='dingtalk');
 assert.deepEqual(new Set(rows.map(x=>x.id)),new Set(['morning','span','all-day']));assert.equal(rows.find(x=>x.id==='span').time,'跨日');assert.equal(rows.find(x=>x.id==='all-day').time,'全天');assert(rows.every(x=>x.status==='只读'));assert.equal(rows.find(x=>x.id==='morning').location,'会议室');
 assert(!todayTasks(state,'personal',date,external).items.some(x=>x.source==='dingtalk'));
});

test('daily feed excludes retired DingTalk snapshot and never reads its table',async()=>{
 const today=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Shanghai'});let externalReads=0;
 const external={id:'dd-api',title:'源日历会议',start:today+'T09:00',end:today+'T10:00',allDay:false,location:'线上',detail:''};
 const env={TRACKER_USER:'u',TRACKER_PASSWORD:'p',DINGTALK_CALENDAR_SYNC_SECRET:'test-only',DB:{prepare(query){return {async run(){return {}},async first(){if(query.includes('FROM dingtalk_calendar')){externalReads++;return {payload:JSON.stringify({events:[external],lastSyncedAt:new Date().toISOString()})};}return {payload:JSON.stringify({...state,archive:[],priorities:{},projects:[]}),version:1};}};}}};
 const request=scope=>new Request('https://test.local/api/today-tasks?scope='+scope,{headers:{Authorization:'Basic '+btoa('u:p')}});
 const work=await worker.fetch(request('work'),env);assert.equal(work.status,200);assert(!(await work.json()).items.some(x=>x.source==='dingtalk'));assert.equal(externalReads,0);
 const personal=await worker.fetch(request('personal'),env);assert.equal(personal.status,404);assert.equal(externalReads,0);
});
