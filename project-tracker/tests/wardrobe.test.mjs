import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{validWorkspace} from './helpers/session-worker.mjs';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const image='/api/wardrobe-images/11111111-1111-4111-8111-111111111111';
const clothing=(id,category,seasons=['spring'])=>({id,name:id,color:'白色',category,seasons,image});
const workspace={tasks:[],notes:[],events:[],wardrobe:[clothing('top','top'),clothing('bottom','bottom')],outfits:[{id:'o',name:'春季组合',season:'spring',items:['top','bottom']}]};
test('wardrobe validates photos, seasons and outfit references',()=>{
 assert.equal(validWorkspace(workspace),true);
 for(const mutate of [w=>w.wardrobe[0].image='javascript:alert(1)',w=>w.wardrobe[0].seasons=['invalid'],w=>w.outfits[0].items=['missing'],w=>w.wardrobe.push(w.wardrobe[0])]){const w=structuredClone(workspace);mutate(w);assert.equal(validWorkspace(w),false);}
});
const html=readFileSync(new URL('../workbench.html',import.meta.url),'utf8');
const fn=vm.runInNewContext(html.slice(html.indexOf('function basicOutfit('),html.indexOf('let outfitSaveItems='))+';basicOutfit');
test('seasonal outfit suggestions only use eligible items and require a complete base',()=>{
 const clothes=[clothing('t','top'),clothing('b','bottom'),clothing('coat','outer',['winter']),clothing('shoe','shoes')];
 assert.equal(JSON.stringify(fn(clothes,'spring')),JSON.stringify(['t','b','shoe']));assert.equal(fn(clothes,'winter').length,0);
 assert.equal(JSON.stringify(fn([clothing('dress','dress',['summer']),clothing('coat','outer',['summer'])],'summer')),JSON.stringify(['dress']));
 assert.deepEqual([...fn([clothing('shirt','shortSleeve',['summer']),clothing('pants','bottom',['summer'])],'summer')],['shirt','pants']);
});
test('cloud photo upload stays authenticated, checks origin and serves uploaded bytes',async()=>{
 const photos=new Map();const env={TRACKER_USER:'u',TRACKER_PASSWORD:'p',DB:{prepare(sql){let args;return {bind(...a){args=a;return this;},async run(){if(sql.startsWith('INSERT'))photos.set(args[0],args[1]);return {};},async first(){return photos.has(args[0])?{bytes:photos.get(args[0])}:null;}};}}};
 const req=(auth=true,origin='https://test.local',body=new Uint8Array([255,216,255,217]))=>new Request('https://test.local/api/wardrobe-images',{method:'POST',headers:{...(auth?{Authorization:'Basic '+btoa('u:p')}:{ }),Origin:origin,'Content-Type':'image/jpeg'},body});
 assert.equal((await worker.fetch(req(false),env)).status,401);assert.equal((await worker.fetch(req(true,'https://evil.local'),env)).status,403);assert.equal((await worker.fetch(req(true,'https://test.local',new Uint8Array([1,2,3,4])),env)).status,400);
 const r=await worker.fetch(req(),env);assert.equal(r.status,200);const path=(await r.json()).image;const fetched=await worker.fetch(new Request('https://test.local'+path,{headers:{Authorization:'Basic '+btoa('u:p')}}),env);assert.equal(fetched.headers.get('Content-Type'),'image/jpeg');assert.deepEqual(new Uint8Array(await fetched.arrayBuffer()),new Uint8Array([255,216,255,217]));
});

test('clothing material and purchase year accept new records and preserve legacy compatibility',()=>{
 const updated=structuredClone(workspace);
 Object.assign(updated.wardrobe[0],{material:'100% 棉',purchaseYear:'2025'});
 assert.equal(validWorkspace(updated),true);
 updated.wardrobe[0].purchaseYear='25';
 assert.equal(validWorkspace(updated),false);
 updated.wardrobe[0].purchaseYear='';
 updated.wardrobe[0].material='棉'.repeat(201);
 assert.equal(validWorkspace(updated),false);
 assert.equal(validWorkspace(workspace),true);
});

test('split autumn seasons and optional prices validate alongside legacy autumn',()=>{
 const updated=structuredClone(workspace);
 updated.wardrobe[0].seasons=['autumn','earlyAutumn','lateAutumn'];
 updated.wardrobe[0].price=129.95;
 for(const season of ['autumn','earlyAutumn','lateAutumn']){
  updated.outfits[0].season=season;
  assert.equal(validWorkspace(updated),true);
 }
 for(const price of [-1,1.001,'10']){
  updated.wardrobe[0].price=price;
  assert.equal(validWorkspace(updated),false);
 }
});
