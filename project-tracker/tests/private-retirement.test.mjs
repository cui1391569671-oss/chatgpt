import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './helpers/session-worker.mjs';

test('retired private routes cannot read or write stored data',async()=>{
 const origin='https://test.local';
 const env={TRACKER_USER:'user',TRACKER_PASSWORD:'fixture',DEEPSEEK_API_KEY:'fixture',DB:{prepare(){assert.fail('Private route accessed storage');}}};
 const cookieHeaders={Authorization:'Basic '+btoa('user:fixture')};
 const redirect=await worker.fetch(new Request(origin+'/personal?view=notes'),env);
 assert.equal(redirect.status,302);
 assert.equal(redirect.headers.get('Location'),'/work');
 const paths=['/api/workspace','/api/workspace?scope=personal','/api/workspace/patch?scope=personal',
  '/api/today-tasks?scope=personal','/api/reminders?scope=personal','/api/ai/conversations?scope=personal',
  '/api/note-images/personal/a','/api/calendar-images/personal/a','/api/photography',
  '/api/wardrobe-images/a','/assets/fitness/example','/api/vocabulary/push','/api/daily-sentence',
  '/api/media/search','/api/media/image','/api/steam-review','/api/game-cover','/api/maintenance/audit'];
 for(const path of paths){
  for(const method of ['GET','POST']){
   const response=await worker.fetch(new Request(origin+path,{method,headers:cookieHeaders}),env);
   assert.equal(response.status,404,method+' '+path);
  }
 }
});
