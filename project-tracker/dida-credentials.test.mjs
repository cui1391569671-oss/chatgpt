import {test} from 'node:test';
import assert from 'node:assert/strict';
import {didaCredentialUnavailable,resolveTrackerDidaCredential,recordTrackerDidaSuccess} from './dida-credentials.mjs';

import {syncDida} from './dida-sync.mjs';
import {didaWorkProject} from './dida-connection.mjs';
import worker from './tests/helpers/session-worker.mjs';

const binding=(value)=>({get:async()=>value});
test('central credential works without a worker-local key',async()=>{
 assert.deepEqual(await resolveTrackerDidaCredential({DIDA_SHARED_TOKEN:binding('synthetic-shared')}),{token:'synthetic-shared',source:'store'});
});
test('same old credential uses store, mismatch preserves legacy source',async()=>{
 assert.deepEqual(await resolveTrackerDidaCredential({DIDA_API_TOKEN:'same',DIDA_SHARED_TOKEN:binding('same')}),{token:'same',source:'store'});
 assert.deepEqual(await resolveTrackerDidaCredential({DIDA_API_TOKEN:'old',DIDA_SHARED_TOKEN:binding('different')}),{token:'old',source:'legacy-mismatch'});
});
test('unavailable store fails closed if no legacy key',async()=>{
 const DIDA_SHARED_TOKEN={get:async()=>{throw Error('unavailable')}};
 assert.deepEqual(await resolveTrackerDidaCredential({DIDA_SHARED_TOKEN}),{token:'',source:'legacy-unavailable'});
 assert.deepEqual(await resolveTrackerDidaCredential({DIDA_SHARED_TOKEN,DIDA_API_TOKEN:'  '}),{token:'',source:'legacy-unavailable'});
 assert.deepEqual(await resolveTrackerDidaCredential({DIDA_SHARED_TOKEN,DIDA_API_TOKEN:'old'}),{token:'old',source:'legacy-unavailable'});
});
test('success state is bounded and excludes token and task content',async()=>{
 let record;
 await recordTrackerDidaSuccess({SERVICE_HUB_STATE:{put:async(key,value)=>{record={key,value:JSON.parse(value)}}}},'store');
 assert.equal(record.key,'project-tracker-dida-last-success');
 assert.deepEqual(Object.keys(record.value).sort(),['source','status','verifiedAt']);
 assert.equal(record.value.status,'verified');
 assert.equal(record.value.source,'store');
 assert.ok(Number.isFinite(Date.parse(record.value.verifiedAt)));
});

function syncFixture(failRead=false){
 const writes=[],auth=[];
 const DB={prepare(){return {bind(){return this;},run:async()=>({meta:{changes:1}}),all:async()=>({results:[]})};}};
 const env={DB,DIDA_SHARED_TOKEN:binding('synthetic-shared'),SERVICE_HUB_STATE:{put:async(key,value)=>writes.push({key,value:JSON.parse(value)})}};
 const fetcher=async(url,opts)=>{
  assert.equal(url,'https://mcp.dida365.com');
  auth.push(opts.headers.get('Authorization'));
  const request=JSON.parse(opts.body);
  if(request.method==='notifications/initialized')return new Response(null,{status:202});
  if(failRead&&request.method==='tools/call')return new Response(null,{status:503});
  const result=request.method==='initialize'?{protocolVersion:'2025-03-26'}:{structuredContent:{project:{id:didaWorkProject},tasks:[]}};
  return Response.json({jsonrpc:'2.0',id:request.id,result});
 };
 return {env,fetcher,writes,auth};
}
test('actual sync path reads with shared token and records only confirmed success',async()=>{
 const {env,fetcher,writes,auth}=syncFixture();
 await syncDida(env,{workWorkspace:{tasks:[]}},fetcher);
 assert.ok(auth.length>0&&auth.every(value=>value==='Bearer synthetic-shared'));
 assert.equal(writes.length,1);
 assert.equal(writes[0].value.source,'store');
});
test('failed actual read does not record success',async()=>{
 const {env,fetcher,writes}=syncFixture(true);
 await assert.rejects(syncDida(env,{workWorkspace:{tasks:[]}},fetcher));
 assert.equal(writes.length,0);
});

test('sync reports an unavailable credential before taking a lock and succeeds after recovery',async(t)=>{
 const {env,fetcher,writes,auth}=syncFixture();
 const state={workWorkspace:{tasks:[]}};
 const prepare=t.mock.method(env.DB,'prepare');
 await syncDida({...env,DIDA_SHARED_TOKEN:undefined},state,fetcher);
 env.DIDA_SHARED_TOKEN=binding('');
 await assert.rejects(syncDida(env,state,fetcher),{message:didaCredentialUnavailable});
 assert.equal(prepare.mock.callCount(),0);
 assert.equal(auth.length,0);
 assert.equal(writes.length,0);

 env.DIDA_SHARED_TOKEN=binding('synthetic-shared');
 await syncDida(env,state,fetcher);
 assert.equal(writes.length,1);
});

test('test task can be sent once on the same day after the shared credential recovers',async(t)=>{
 let receipt;
 let ready=false;
 const DB={prepare(sql){
  return {
   bind(...args){this.args=args;return this;},
   async first(){return receipt?{result:receipt}:null;},
   async run(){
    if(sql.startsWith('CREATE'))return {};
    if(sql.startsWith('INSERT')){
     if(receipt!==undefined)return {meta:{changes:0}};
     receipt=null;
     return {meta:{changes:1}};
    }
    assert.match(sql,/^UPDATE dida_test_receipts/);
    receipt=this.args[0];
    return {meta:{changes:1}};
   }
  };
 }};
 const prepare=t.mock.method(DB,'prepare');
 const fetcher=t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,'https://mcp.dida365.com');
  assert.equal(opts.headers.get('Authorization'),'Bearer synthetic-shared');
  const request=JSON.parse(opts.body);
  if(request.method==='notifications/initialized')return new Response(null,{status:202});
  const result=request.method==='initialize'
   ?{protocolVersion:'2025-03-26'}
   :{structuredContent:{projectId:didaWorkProject,id:'synthetic-task'}};
  return Response.json({jsonrpc:'2.0',id:request.id,result});
 });
 const env={
  DB,TRACKER_USER:'user',TRACKER_PASSWORD:'password',
  DIDA_SHARED_TOKEN:{async get(){if(!ready)throw new Error('synthetic provider failure');return 'synthetic-shared';}}
 };
 const call=(path,method)=>worker.fetch(new Request('https://test.local/api/account/dida/'+path,{
  method,headers:{Authorization:'Basic '+btoa('user:password'),Origin:'https://test.local'}
 }),env);
 for(const [path,method] of [['status','GET'],['test/reminder','POST'],['test','POST']]){
  const response=await call(path,method);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:didaCredentialUnavailable});
 }
 assert.equal(prepare.mock.callCount(),0);
 assert.equal(fetcher.mock.callCount(),0);

 ready=true;
 const response=await call('test','POST');
 assert.equal(response.status,200);
 const task=await response.json();
 assert.equal(task.id,'synthetic-task');
 assert.equal(fetcher.mock.callCount(),3);
 assert.deepEqual(await (await call('test','POST')).json(),task);
 assert.equal(fetcher.mock.callCount(),3);
});
