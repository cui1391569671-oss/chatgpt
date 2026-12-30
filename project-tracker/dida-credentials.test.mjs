import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveTrackerDidaCredential,recordTrackerDidaSuccess} from './dida-credentials.mjs';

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

import {syncDida} from './dida-sync.mjs';
import {didaWorkProject} from './dida-connection.mjs';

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
