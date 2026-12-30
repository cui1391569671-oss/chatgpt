// Runs only synthetic data in Miniflare's local D1 emulator. No remote binding or .dev.vars.
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {deriveVaultKey,newVaultSalt,encryptVault,decryptVault} from '../personal-vault.mjs';
const dashboardSecret='synthetic-dashboard-collector-only';
const folder=await mkdtemp(join(tmpdir(),'workbench-local-d1-'));
let mf;
try{
 const bundle=join(folder,'worker.mjs');
 await build({entryPoints:[fileURLToPath(new URL('../worker.mjs',import.meta.url))],bundle:true,format:'esm',platform:'neutral',target:'es2022',outfile:bundle});
 mf=new Miniflare({d1Persist:join(folder,'d1'),modules:true,modulesRoot:folder,scriptPath:bundle,compatibilityDate:'2026-07-30',host:'127.0.0.1',port:0,d1Databases:{DB:'audit-synthetic-db'},bindings:{TRACKER_USER:'audit-user',TRACKER_PASSWORD:'audit-local-only',PROJECT_DASHBOARD_SYNC_SECRET:dashboardSecret},outboundService:()=>new Response(JSON.stringify({items:[],error:'Synthetic preview: external services disabled'}),{status:503,headers:{'Content-Type':'application/json'}})});
 const db=await mf.getD1Database('DB');
 await db.prepare('CREATE TABLE tracker_state (id INTEGER PRIMARY KEY, payload TEXT NOT NULL, version INTEGER NOT NULL)').run();
 const note={id:'private-note',title:'Synthetic private note',body:'local only',updatedAt:new Date().toISOString()};
 const state={data:[],archive:[],projects:['Synthetic project'],priorities:{},deletedProjects:[],workspace:{tasks:[],notes:[note],events:[]},workWorkspace:{tasks:[],notes:[{...note,id:'historic-work-note'}],events:[{id:'historic-event',title:'Historical event',start:'2026-01-01T09:00',end:'2026-01-01T10:00',location:'',detail:''}]},workspaceVersions:{work:1,personal:1}};
 await db.prepare('INSERT INTO tracker_state VALUES (1,?,1)').bind(JSON.stringify(state)).run();
 const url=await mf.ready;
 const login=await mf.dispatchFetch(new URL('/auth/login',url),{method:'POST',headers:{Origin:url.origin,'Content-Type':'application/x-www-form-urlencoded','CF-Connecting-IP':'192.0.2.1'},body:'username=audit-user&password=audit-local-only',redirect:'manual'});
 assert.equal(login.status,303);const cookie=login.headers.get('Set-Cookie').split(';')[0];
 const call=(path,body)=>mf.dispatchFetch(new URL(path,url),{method:body?'POST':'GET',headers:{Origin:url.origin,Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 const snapshot={observedAt:new Date().toISOString(),projects:{favorites:{metrics:{total:4,recent:2},jobs:[]},dida:{metrics:{pending:2,overdue:1},jobs:[]},dingtalk:{metrics:{reminders:null,unclosed:3},jobs:[]},english:{metrics:{words:10,grammar:2},jobs:[]}}};
 assert.equal(await (await call('/api/project-dashboard')).json(),null);
 assert.equal((await mf.dispatchFetch(new URL('/api/project-dashboard',url))).status,401);
 const push=async data=>{
  const body=JSON.stringify(data),timestamp=String(Date.now());
  const signature=createHmac('sha256',dashboardSecret).update(timestamp+'.'+body).digest('hex');
  return mf.dispatchFetch(new URL('/api/project-dashboard/push',url),{method:'POST',headers:{'Content-Type':'application/json','X-Dashboard-Timestamp':timestamp,'X-Dashboard-Signature':signature},body});
 };
 assert.equal((await mf.dispatchFetch(new URL('/api/project-dashboard/push',url),{method:'POST',body:JSON.stringify(snapshot)})).status,401);
 assert.equal((await (await push(snapshot)).json()).stored,true);
 assert.equal((await (await push(snapshot)).json()).stored,false);
 assert.deepEqual(await (await call('/api/project-dashboard')).json(),snapshot);
 const levelsSnapshot=structuredClone(snapshot);
 levelsSnapshot.observedAt=new Date(Date.parse(snapshot.observedAt)+1).toISOString();
 levelsSnapshot.projects.english.levels={words:[4,3,2,1,0],grammar:[1,1,0,0,0]};
 const invalidLevels=structuredClone(levelsSnapshot);
 invalidLevels.projects.english.levels.words[0]=5;
 assert.equal((await push(invalidLevels)).status,400);
 assert.equal((await (await push(levelsSnapshot)).json()).stored,true);
 assert.deepEqual(await (await call('/api/project-dashboard')).json(),levelsSnapshot);
 // The operational status snapshot is a separately authenticated cache and never overwrites metrics.
 assert.equal(await (await call('/api/work-automations')).json(),null);
 assert.equal((await mf.dispatchFetch(new URL('/api/work-automations',url))).status,401);
 const automationSnapshot={observedAt:new Date().toISOString(),automations:[{id:'weekly-issues',label:'每周问题提醒',source:'aliyun',kind:'push',state:'failure',at:new Date().toISOString(),nextAt:null,lastPush:{state:'success',at:new Date().toISOString()}}]};
 const pushAutomation=async data=>{const body=JSON.stringify(data),timestamp=String(Date.now()),signature=createHmac('sha256',dashboardSecret).update(timestamp+'.'+body).digest('hex');return mf.dispatchFetch(new URL('/api/work-automations/push',url),{method:'POST',headers:{'Content-Type':'application/json','X-Dashboard-Timestamp':timestamp,'X-Dashboard-Signature':signature},body});};
 assert.equal((await mf.dispatchFetch(new URL('/api/work-automations/push',url),{method:'POST',body:JSON.stringify(automationSnapshot)})).status,401);
 assert.equal((await (await pushAutomation(automationSnapshot)).json()).stored,true);
 assert.equal((await (await pushAutomation(automationSnapshot)).json()).stored,false);
 const invalidAutomation=structuredClone(automationSnapshot);invalidAutomation.automations[0].state='delivered-maybe';assert.equal((await pushAutomation(invalidAutomation)).status,400);
 assert.deepEqual(await (await call('/api/work-automations')).json(),automationSnapshot);
 const withFrequency=structuredClone(automationSnapshot);withFrequency.observedAt=new Date(Date.parse(automationSnapshot.observedAt)+1).toISOString();withFrequency.automations[0].frequency='每周一 09:00';
 const invalidFrequency=structuredClone(withFrequency);invalidFrequency.automations[0].frequency='x'.repeat(121);assert.equal((await pushAutomation(invalidFrequency)).status,400);
 assert.equal((await (await pushAutomation(withFrequency)).json()).stored,true);
 assert.deepEqual(await (await call('/api/work-automations')).json(),withFrequency);
 assert.equal((await (await pushAutomation(automationSnapshot)).json()).stored,false);
 assert.deepEqual(await (await call('/api/project-dashboard')).json(),levelsSnapshot);
 const beauty={id:'synthetic-beauty',title:'隔离护肤记录',category:'skincare',date:'2026-11-08',products:'演示产品',detail:'隔离检查'};
 assert.equal((await call('/api/workspace/patch?scope=personal',{operations:[{collection:'beautyRecords',id:beauty.id,action:'create',record:beauty}]})).status,404);
 assert.equal((await call('/api/workspace/patch?scope=work',{operations:[{collection:'beautyRecords',id:beauty.id,action:'create',record:beauty}]})).status,400);
 assert.equal((await call('/api/workspace/patch?scope=personal',{operations:[{collection:'beautyRecords',id:beauty.id,action:'delete',before:beauty}]})).status,404);
 for(const retired of ['/api/dingtalk-calendar?scope=work','/api/dingtalk-calendar/push','/api/account/dida/calendar/status'])assert.equal((await call(retired)).status,404);
 assert.equal((await call('/api/dingtalk-calendar/push',{})).status,404);
 assert.equal((await call('/api/project-plan')).status,404);
 assert.equal((await call('/api/project-plan/push',{})).status,404);
 const record={id:'synthetic-task',title:'Synthetic task',done:false,priority:'normal',dueDate:'',detail:''};
 let result=await call('/api/workspace/patch?scope=work',{operations:[{collection:'tasks',id:record.id,action:'create',record}]});assert.equal(result.status,200);
 assert.equal((await call('/api/workspace?scope=personal')).status,404);
 result=await call('/api/workspace/patch?scope=work',{operations:[{collection:'tasks',id:record.id,action:'update',changes:{title:{before:{exists:true,value:'stale'},after:{exists:true,value:'overwrite'}}}}]});assert.equal(result.status,409);
 assert.equal((await(await call('/api/workspace?scope=work')).json()).workspace.tasks[0].title,record.title);
 // Repeated create stays idempotent; unrelated private/project writes preserve work data.
 result=await call('/api/workspace/patch?scope=work',{operations:[{collection:'tasks',id:record.id,action:'create',record}]});assert.equal(result.status,200);
 const issue={id:'issue-1',project:'Synthetic project',task:'Synthetic issue',reason:'',plannedDate:'',note:'',status:'进行中',done:false};
 assert.equal((await call('/api/state/patch',{operations:[{collection:'data',id:issue.id,action:'create',record:issue}]})).status,200);
 assert.equal((await call('/api/state/patch',{operations:[{collection:'data',id:issue.id,action:'update',changes:{plannedDate:{before:{exists:true,value:''},after:{exists:true,value:'2026-02-30'}}}}]})).status,400);
 assert.equal((await(await call('/api/state')).json()).data[0].plannedDate,'');
 assert.equal((await call('/api/maintenance/audit')).status,404);
 assert.equal((await(await call('/api/workspace?scope=work')).json()).workspace.tasks.length,1);
 const persisted=await db.prepare('SELECT payload FROM tracker_state WHERE id=1').first('payload');
 assert.deepEqual(JSON.parse(persisted).workspace.notes,[note]);
 assert.deepEqual(JSON.parse(persisted).workWorkspace.notes,state.workWorkspace.notes);
 assert.deepEqual(JSON.parse(persisted).workWorkspace.events,state.workWorkspace.events);
 const active=await(await call('/api/workspace?scope=work')).json();
 for(const collection of ['notes','events']){
  assert.equal((await call('/api/workspace/patch?scope=work',{operations:[{collection,id:active.workspace[collection][0].id,action:'delete',before:active.workspace[collection][0]}]})).status,410);
  assert.equal((await call('/api/workspace?scope=work',{version:active.version,workspace:{...active.workspace,[collection]:[]}})).status,410);
 }
 assert.deepEqual((await(await call('/api/workspace?scope=work')).json()),active);
 for(const view of ['notes','calendar']){
  const retired=await mf.dispatchFetch(new URL('/work?view='+view,url),{redirect:'manual',headers:{Cookie:cookie}});
  assert.equal(retired.status,302);assert.equal(retired.headers.get('Location'),'/work');
 }

 const upload=await mf.dispatchFetch(new URL('/api/calendar-images/work',url),{method:'POST',headers:{Origin:url.origin,Cookie:cookie,'Content-Type':'image/jpeg'},body:new Uint8Array([255,216,255,217])});
 assert.equal(upload.status,410);
 const salt=newVaultSalt(),key=await deriveVaultKey('synthetic-vault-password',salt),envelope=await encryptVault([],key,salt);
 const putVault=body=>mf.dispatchFetch(new URL('/api/account/vault',url),{method:'PUT',headers:{Origin:url.origin,Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await putVault({version:0,envelope})).status,200);
 assert.equal((await putVault({version:0,envelope})).status,409);
 const vault=await(await call('/api/account/vault')).json();assert.deepEqual(await decryptVault(vault.envelope,key),[]);
 assert.equal((await call('/api/state/patch',{operations:[{collection:'data',id:issue.id,action:'delete',before:issue}]})).status,200);
 assert.equal((await(await call('/api/state')).json()).data.length,0);
 const legacyHeaders={Authorization:'Basic '+btoa('audit-user:audit-local-only'),'CF-Connecting-IP':'192.0.2.3'};
 const legacyPage=await mf.dispatchFetch(new URL('/work',url),{headers:legacyHeaders});assert.equal(legacyPage.status,200);
 const upgradedCookie=legacyPage.headers.get('Set-Cookie')?.split(';')[0];assert.ok(upgradedCookie);
 const upgraded=await Promise.all(Array.from({length:12},()=>mf.dispatchFetch(new URL('/work',url),{headers:{...legacyHeaders,Cookie:upgradedCookie}})));
 assert.ok(upgraded.every(response=>response.status===200));
 const basic={Authorization:'Basic '+btoa('audit-user:wrong'),'CF-Connecting-IP':'192.0.2.2'};
 for(let i=0;i<10;i++)assert.equal((await mf.dispatchFetch(new URL('/work',url),{headers:basic})).status,401);
 assert.equal((await mf.dispatchFetch(new URL('/work',url),{headers:{...basic,Authorization:'Basic '+btoa('audit-user:audit-local-only')}})).status,429);
 assert.equal((await call('/work')).status,200);
 console.log(JSON.stringify({localD1:true,compatibilityDate:'2026-07-30',productionCompatibilityVerified:false,remoteAccess:false,login:true,scopeIsolation:true,fieldConflict:true,basicLimit:true,cookieStillWorks:true,legacyBasicUpgrade:true,idempotentCreate:true,mixedWritesPreserved:true,vaultRoundtrip:true,vaultConflict:true,projectDelete:true}));
 if(process.argv.includes('--serve')){
  console.log('Preview '+url.origin+' (synthetic login: audit-user / audit-local-only; no production data)');
  await new Promise(resolve=>{process.once('SIGINT',resolve);process.once('SIGTERM',resolve);});
 }
}finally{await mf?.dispose();await rm(folder,{recursive:true,force:true});}
