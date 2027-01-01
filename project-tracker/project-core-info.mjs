import {validProjectBudget} from './project-budget.mjs';
import {readBoundedText,RequestBodyLimitError} from './request-body.mjs';
export function validProjectCoreInfo(value){
 const text=(v,max)=>typeof v==='string'&&v.length<=max;
 const validAliases=aliases=>aliases===undefined||Array.isArray(aliases)&&aliases.length<=20&&aliases.every(alias=>text(alias,300)&&alias.trim());
 return !!value&&value.sourceSpreadsheetId==='1ta_eTbXEwFFr-r3szbPVgI83m2BBBzc_e5tYYs3HdcM'&&text(value.sourceTitle,200)&&/^\d{4}-\d{2}-\d{2}$/.test(value.syncedAt)&&Array.isArray(value.items)&&value.items.length<=200&&new Set(value.items.map(x=>x?.projectCode)).size===value.items.length&&new Set(value.items.map(x=>x?.sourceSheetId)).size===value.items.length&&value.items.every(x=>x&&(x.budget===undefined||validProjectBudget(x.budget))&&text(x.projectCode,80)&&x.projectCode.trim()&&text(x.projectName,300)&&x.projectName.trim()&&validAliases(x.aliases)&&(x.contractAmount===undefined||text(x.contractAmount,300))&&['supplyScope','transport','palletSize','equipmentLoad'].every(k=>text(x[k],5000))&&(x.efficiency===undefined||text(x.efficiency,5000))&&text(x.sourceSheet,300)&&Number.isInteger(x.sourceSheetId)&&x.sourceSheetId>=0&&text(x.sourceUpdatedAt,40));
}

// Read-only snapshot access for server-rendered labels. A missing table, a
// missing row or malformed JSON all degrade to "no codes": labels then show the
// project name alone instead of falling back to a stored legacy number.
export async function readProjectCoreItems(env){
 try{
  const row=await env.DB.prepare('SELECT payload FROM project_core_information WHERE id=1').first();
  if(!row)return [];
  const payload=JSON.parse(row.payload);
  return Array.isArray(payload?.items)?[...payload.items,...(Array.isArray(payload.archivedItems)?payload.archivedItems:[])]:[];
 }catch{return [];}
}

export async function projectCoreInfoRoute(request,env){
 const respond=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if(!['GET','PUT'].includes(request.method))return respond({error:'不支持的操作'},405);
 if(request.method==='PUT'){
  if(env.PROJECT_CORE_SYNC_SECRET)return respond({error:'自动同步已配置，请在项目信息表中修改资料'},409);
  if(request.headers.get('Origin')!==new URL(request.url).origin)return respond({error:'Invalid origin'},403);
  let raw;try{raw=await readBoundedText(request,1000000);}catch(e){if(e instanceof RequestBodyLimitError)return respond({error:'数据过大'},413);throw e;}
  let payload;try{payload=JSON.parse(raw);}catch{return respond({error:'数据格式不正确'},400);}
  if(!validProjectCoreInfo(payload))return respond({error:'项目信息格式不正确'},400);
  await env.DB.prepare('CREATE TABLE IF NOT EXISTS project_core_information (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)').run();
  await env.DB.prepare('INSERT INTO project_core_information (id,payload) VALUES (1,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').bind(JSON.stringify(payload)).run();
  return respond({ok:true,count:payload.items.length});
 }
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS project_core_information (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)').run();
 const row=await env.DB.prepare('SELECT payload FROM project_core_information WHERE id=1').first();
 const payload=row?JSON.parse(row.payload):{items:[],syncedAt:null};
 return respond({...payload,sync:{configured:!!env.PROJECT_CORE_SYNC_SECRET,connected:payload.syncMode==='apps-script',automationInstalled:payload.automationInstalled===true,lastSyncedAt:payload.lastSyncedAt||null}});
}
