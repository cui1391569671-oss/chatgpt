import test from 'node:test';
import assert from 'node:assert/strict';
import {validWorkspace} from './helpers/session-worker.mjs';

import {mediaDisplayStatus,mediaTrackingStatus,mediaTrackingHistory,mediaProgressUnit,mediaTrackingStats} from '../media-tracking.mjs';
const base={id:'a',title:'作品',platform:'',completedDate:'2026-10-10',rating:null,detail:''};
const valid=item=>validWorkspace({tasks:[],notes:[],events:[],completedGames:[item]});
test('legacy media stays completed; planned and active media can be saved without completion dates',()=>{
 assert.equal(mediaTrackingStatus(base),'completed');assert.equal(valid(base),true);
 for(const trackingStatus of ['planned','in_progress','on_hold','dropped'])assert.equal(valid({...base,trackingStatus,completedDate:'',progress:3,total:12,season:1,repeats:0}),true);
 assert.equal(valid({...base,trackingStatus:'completed',completedDate:''}),false);
 assert.equal(valid({...base,completedDate:''}),false);
 assert.equal(valid({...base,trackingStatus:'bogus'}),false);
});
test('progress, seasons, repeats, dates and history reject malformed or contradictory data',()=>{
 for(const change of [{progress:-1},{progress:.5},{total:2,progress:3},{repeats:-1},{season:'1'},{startedDate:'2026-10-11'},{completedDate:'2026-02-31'},{history:[{at:'not-a-date'}]}])assert.equal(valid({...base,...change}),false,JSON.stringify(change));
 const item={...base,mediaType:'anime',trackingStatus:'in_progress',completedDate:'',progress:1,total:12,season:1,repeats:0};item.history=mediaTrackingHistory(null,item,'2026-10-16T12:00:00Z');assert.equal(valid(item),true);
 assert.equal(mediaTrackingHistory(item,item).length,1);
 const next={...item,progress:2};next.history=mediaTrackingHistory(item,next);assert.equal(next.history.length,2);assert.equal(next.history[1].progress,2);assert.equal(item.history.length,1);
 const full={...item,history:Array(100).fill(item.history[0])};assert.equal(mediaTrackingHistory(full,{...full,progress:3}).length,100);
 assert.equal(mediaProgressUnit(item),'集');assert.equal(mediaProgressUnit({...item,mediaType:'game'}),'小时');
});
test('yearly completion stats exclude planned and active records and keep legacy history',()=>{
 assert.deepEqual(mediaTrackingStats([base,{...base,trackingStatus:'planned'},{...base,trackingStatus:'in_progress'},{...base,completedDate:'2025-01-01'}],2026),{total:4,active:1,planned:1,completed:1});
});

test('two visible status groups retain legacy records and history without mutation',()=>{
 const records=[base,...['planned','in_progress','on_hold','dropped','completed'].map(trackingStatus=>({...base,trackingStatus,progress:3,history:[{status:trackingStatus}]}))];
 const before=structuredClone(records);
 assert.deepEqual(records.map(mediaDisplayStatus),['completed','planned','planned','planned','planned','completed']);
 assert.deepEqual(records,before);
});
