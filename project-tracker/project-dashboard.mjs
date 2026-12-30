import {readBoundedText, RequestBodyLimitError} from './request-body.mjs';

const projectKeys = ['favorites','dida','dingtalk','english'];
const metricKeys = {
 favorites: ['total','recent'],
 dida: ['pending','overdue'],
 dingtalk: ['reminders','unclosed'],
 english: ['words','grammar']
};
const jobStates = ['success','failure','unknown','inactive'];
const json = (value,status=200) => Response.json(value,{status,headers:{'Cache-Control':'no-store'}});
const validTime = value => typeof value==='string' && Number.isFinite(Date.parse(value));
const createTable = 'CREATE TABLE IF NOT EXISTS project_dashboard (id INTEGER PRIMARY KEY CHECK(id=1), observed_at INTEGER NOT NULL, payload TEXT NOT NULL)';

function validProjectSnapshot(input, now) {
 if(!input || !validTime(input.observedAt) || Date.parse(input.observedAt)>now+60000 || !input.projects) return false;
 if(Object.keys(input.projects).length!==projectKeys.length)return false;
 return projectKeys.every(key=>{
  const project=input.projects[key];
  if(!project || !project.metrics || Object.keys(project.metrics).length!==metricKeys[key].length || !Array.isArray(project.jobs) || project.jobs.length>6)return false;
  if(!metricKeys[key].every(metric=>project.metrics[metric]===null||Number.isSafeInteger(project.metrics[metric])&&project.metrics[metric]>=0))return false;
  if(key==='english' && project.levels!==undefined){
   const levels=project.levels;
   if(!levels||typeof levels!=='object'||Object.keys(levels).length!==2)return false;
   if(!metricKeys.english.every(metric=>{
    const counts=levels[metric];
    return counts===null||Array.isArray(counts)&&counts.length===5&&counts.every(count=>Number.isSafeInteger(count)&&count>=0)&&counts.reduce((sum,count)=>sum+count,0)===project.metrics[metric];
   }))return false;
  }
  return project.jobs.every(job=>job&&typeof job.label==='string'&&job.label.length>0&&job.label.length<=60&&jobStates.includes(job.state)&&(job.at===null||validTime(job.at)));
 });
}
export async function dashboardRead(env) {
 await env.DB.prepare(createTable).run();
 const row=await env.DB.prepare('SELECT payload FROM project_dashboard WHERE id=1').first();
 return json(row?JSON.parse(row.payload):null);
}

async function readSignedPayload(request,env) {
 if(request.method!=='POST')return {error:json({error:'Method not allowed'},405)};
 if(!env.PROJECT_DASHBOARD_SYNC_SECRET)return {error:json({error:'Dashboard collector not configured'},503)};
 const timestamp=request.headers.get('X-Dashboard-Timestamp');
 const sig=request.headers.get('X-Dashboard-Signature')||'';
 const now=Date.now();
 if(!/^\d{13}$/.test(timestamp||'')||Math.abs(now-Number(timestamp))>300000||!/^([a-f0-9]{64})$/.test(sig))return {error:json({error:'Invalid signature'},401)};
 let text;
 try{text=await readBoundedText(request,16000);}catch(error){if(error instanceof RequestBodyLimitError)return {error:json({error:'Payload too large'},413)};throw error;}
 const encoder=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',encoder.encode(env.PROJECT_DASHBOARD_SYNC_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const bytes=Uint8Array.from(sig.match(/../g),part=>parseInt(part,16));
 if(!await crypto.subtle.verify('HMAC',key,bytes,encoder.encode(timestamp+'.'+text)))return {error:json({error:'Invalid signature'},401)};
 let input;
 try{input=JSON.parse(text);}catch{return {error:json({error:'Invalid JSON'},400)};}
 return {input,now};
}

export async function dashboardPush(request,env) {
 const signed=await readSignedPayload(request,env);
 if(signed.error)return signed.error;
 const {input,now}=signed;
 if(!validProjectSnapshot(input,now))return json({error:'Invalid project snapshot'},400);
 // Select only aggregate numeric metrics and bounded job fields for persistent storage.
 const payload={observedAt:new Date(input.observedAt).toISOString(),projects:{}};
 for(const id of projectKeys){
  const project=input.projects[id];
  payload.projects[id]={metrics:Object.fromEntries(metricKeys[id].map(k=>[k,project.metrics[k]])),jobs:project.jobs.map(({label,state,at})=>({label,state,at}))};
  if(id==='english'&&project.levels!==undefined)payload.projects[id].levels={words:project.levels.words,grammar:project.levels.grammar};
 }
 await env.DB.prepare(createTable).run();
 const result=await env.DB.prepare('INSERT INTO project_dashboard(id,observed_at,payload) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET observed_at=excluded.observed_at,payload=excluded.payload WHERE excluded.observed_at>project_dashboard.observed_at').bind(Date.parse(payload.observedAt),JSON.stringify(payload)).run();
 return json({ok:true,stored:result.meta.changes>0});
}

// Work automation statuses are independent of business metrics and their external API availability.
const workAutomationTable='CREATE TABLE IF NOT EXISTS work_automation_status (id INTEGER PRIMARY KEY CHECK(id=1), observed_at INTEGER NOT NULL, payload TEXT NOT NULL)';
const automationStates=['success','failure','no_update','unknown','inactive','scheduled','running'];
const automationSources=['aliyun','mac','codex'];
const automationKinds=['push','sync','submit','collection'];
const nullableTime=value=>value===null||validTime(value);
function validWorkAutomationSnapshot(input,now){
 if(!input||!validTime(input.observedAt)||Date.parse(input.observedAt)>now+60000||!Array.isArray(input.automations)||input.automations.length>32)return false;
 const ids=new Set();
 for(const item of input.automations){
  if(!item||typeof item.id!=='string'||!/^[-a-z0-9]{1,60}$/.test(item.id)||ids.has(item.id)||typeof item.label!=='string'||!item.label.trim()||item.label.length>60||!automationSources.includes(item.source)||!automationKinds.includes(item.kind)||!automationStates.includes(item.state)||!nullableTime(item.at)||!nullableTime(item.nextAt))return false;
  if(item.at!==null&&Date.parse(item.at)>now+60000)return false;
  if(item.frequency!=null&&(typeof item.frequency!=='string'||!item.frequency.trim()||item.frequency.length>120))return false;
  if(item.lastPush!=null&&(!['success','failure','unknown'].includes(item.lastPush.state)||!validTime(item.lastPush.at)||Date.parse(item.lastPush.at)>now+60000||item.kind!=='push'))return false;
  ids.add(item.id);
 }
 return true;
}
export async function workAutomationsRead(env){
 await env.DB.prepare(workAutomationTable).run();
 const row=await env.DB.prepare('SELECT payload FROM work_automation_status WHERE id=1').first();
 return json(row?JSON.parse(row.payload):null);
}
export async function workAutomationsPush(request,env){
 const signed=await readSignedPayload(request,env);
 if(signed.error)return signed.error;
 const {input,now}=signed;
 if(!validWorkAutomationSnapshot(input,now))return json({error:'Invalid automation status snapshot'},400);
 const payload={observedAt:new Date(input.observedAt).toISOString(),automations:input.automations.map(({id,label,source,kind,state,at,nextAt,lastPush,frequency})=>({id,label,source,kind,state,at,nextAt,lastPush:lastPush?{state:lastPush.state,at:lastPush.at}:null,...(frequency!=null?{frequency}: {})}))};
 await env.DB.prepare(workAutomationTable).run();
 const result=await env.DB.prepare('INSERT INTO work_automation_status(id,observed_at,payload) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET observed_at=excluded.observed_at,payload=excluded.payload WHERE excluded.observed_at>work_automation_status.observed_at').bind(Date.parse(payload.observedAt),JSON.stringify(payload)).run();
 return json({ok:true,stored:result.meta.changes>0});
}
