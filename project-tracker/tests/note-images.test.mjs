import test from 'node:test';
import assert from 'node:assert/strict';
import {Miniflare} from 'miniflare';
import worker,{validWorkspace} from './helpers/session-worker.mjs';
import {validNoteImages} from '../workspace-images.mjs';
const origin='https://test.local',jpeg=new Uint8Array([255,216,1,255,217]);
const blank=()=>({tasks:[],notes:[],events:[]});
const note=images=>({id:'photo-note',notebook:'photography',title:'光线',body:'第一行\n第二行',updatedAt:'2026-11-08T00:00:00Z',images});
test('note image refs reject external, duplicate, oversized and invalid refs while legacy notes remain valid',()=>{
 const url='/api/note-images/personal/12345678-1234-1234-1234-123456789012';
 assert(validWorkspace({...blank(),notes:[note(undefined)]}));assert(validNoteImages([url],'personal'));assert(!validNoteImages([url],'work'));
 for(const images of [null,[url,url],Array(5).fill(url),['https://example.com/image.jpg'],[url.replace('note-images','calendar-images')],[123]])assert(!validWorkspace({...blank(),notes:[note(images)]}));
});
test('retired note images remain readable but cannot be uploaded or changed',async t=>{
 const mf=new Miniflare({modules:true,script:'export default {fetch(){return new Response("test")}}',compatibilityDate:'2026-07-30',d1Databases:{DB:'note-image-test'}});t.after(()=>mf.dispose());
 const env={DB:await mf.getD1Database('DB'),TRACKER_USER:'u',TRACKER_PASSWORD:'p'};
 const id='12345678-1234-1234-1234-123456789012';
 await env.DB.prepare('CREATE TABLE note_images(id TEXT PRIMARY KEY,scope TEXT,bytes BLOB)').run();
 await env.DB.prepare('INSERT INTO note_images VALUES(?,?,?)').bind(id,'work',Array.from(jpeg)).run();
 const call=(path,method='GET',body)=>worker.fetch(new Request(origin+path,{method,headers:{Origin:origin,Authorization:'Basic '+btoa('u:p'),'Content-Type':'image/jpeg'},...(body?{body}:{})}),env);
 assert.equal((await call('/api/note-images/work','POST',jpeg)).status,410);
 const response=await call('/api/note-images/work/'+id);assert.equal(response.status,200);assert.deepEqual(new Uint8Array(await response.arrayBuffer()),jpeg);
});

test('note photo drafts retain partial uploads on failure, block concurrent uploads and detach cleanly',async()=>{
 const {readFileSync}=await import('node:fs'),{default:vm}=await import('node:vm');
 const nodes=Object.fromEntries(['noteImageRefs','noteImages','noteImagePreviews','body','noteImageStatus'].map(id=>[id,{value:'',innerHTML:'',listeners:{},addEventListener(event,listener){this.listeners[event]=listener;}}]));
 const url='/api/note-images/personal/12345678-1234-1234-1234-123456789012';let attempts=0,release;
 const context=vm.createContext({AbortController,busy:false,scope:'personal',esc:value=>String(value),$:id=>nodes[id],compressWorkspaceImage:async()=>jpeg,fetch:async()=>{attempts++;if(attempts===1)return {ok:true,json:async()=>({image:url})};return {ok:false,status:503};}});
 vm.runInContext(readFileSync(new URL('../note-images.js',import.meta.url),'utf8').replace(/export /g,''),context);
 context.initNoteImages({});nodes.noteImages.listeners.change({target:{files:[{},{}],value:'x'}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(JSON.parse(nodes.noteImageRefs.value),[url]);assert.match(nodes.noteImageStatus.textContent,/503/);assert(!context.noteImagesPending());
 context.fetch=()=>new Promise(resolve=>{release=resolve;});
 nodes.noteImages.listeners.change({target:{files:[{}],value:'x'}});await new Promise(resolve=>setImmediate(resolve));assert(context.noteImagesPending());
 nodes.body.listeners.paste({clipboardData:{files:[{type:'image/png'}],getData:()=>''},preventDefault(){}});assert.match(nodes.noteImageStatus.textContent,/请稍候/);
 context.destroyNoteImages();context.initNoteImages({images:[]});
 release({ok:true,json:async()=>({image:url})});await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(JSON.parse(nodes.noteImageRefs.value),[]);assert(!context.noteImagesPending());
});
