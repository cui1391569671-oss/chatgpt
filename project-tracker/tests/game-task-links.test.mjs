import test from 'node:test';import assert from 'node:assert/strict';
import {migrateGameTasks,gameRecords} from '../game-task-links.mjs';
import {validWorkspace} from './helpers/session-worker.mjs';
import {recordChanges,WORKSPACE_COLLECTIONS,applyRecordChanges} from '../cloud-records.mjs';
const task=(id,extra={})=>({id,title:'同名游戏',taskType:'game',gamePlatform:'PC',dueDate:'2026-10-20',priority:'high',detail:'保留说明',done:false,...extra});
const game={id:'existing',title:'同名游戏',mediaType:'game',trackingStatus:'in_progress',platform:'PS5',completedDate:'',rating:null,detail:'现有进度',progress:12};
const base=()=>({tasks:[task('a'),task('b',{done:true})],notes:[],events:[],completedGames:[game]});
test('game migration requires explicit choices, preserves reminders and never guesses completion dates',()=>{
 const original=base(),snapshot=structuredClone(original),next=migrateGameTasks(original,[{taskId:'a',targetId:'existing'},{taskId:'b',newId:'new-game'}]);
 assert.deepEqual(original,snapshot);assert.equal(next.tasks.length,2);assert.deepEqual(next.tasks[0],{id:'a',title:'同名游戏',taskType:'task',dueDate:'2026-10-20',priority:'high',detail:'保留说明',done:false,mediaRecordId:'existing'});
 assert.equal(next.tasks[1].done,true);assert.equal(next.tasks[1].dueDate,'2026-10-20');assert.deepEqual(next.completedGames[0],game);assert.equal(next.completedGames[1].trackingStatus,'planned');assert.equal(next.completedGames[1].completedDate,'');assert.equal(validWorkspace(next),true);
 assert.equal(gameRecords({...next,completedGames:[...next.completedGames,{id:'movie',mediaType:'movie'}]}).length,2);
});
test('migration rejects stale and ambiguous operations without mutating originals',()=>{
 const original=base(),snapshot=structuredClone(original);
 for(const choices of [[],[{taskId:'gone',newId:'n'}],[{taskId:'a',targetId:'gone'}],[{taskId:'a',newId:'existing'}],[{taskId:'a',newId:'n'},{taskId:'a',targetId:'existing'}]])assert.throws(()=>migrateGameTasks(original,choices));
 assert.deepEqual(original,snapshot);
});
test('game+reminder migration patches are atomic and idempotent; concurrent fields survive and conflicts cannot half-create games',()=>{
 const original=base(),next=migrateGameTasks(original,[{taskId:'a',newId:'stable-game'}]),ops=recordChanges(original,next,WORKSPACE_COLLECTIONS),concurrent=structuredClone(original);concurrent.tasks[1].detail='另一设备更新';
 const saved=applyRecordChanges(concurrent,ops,WORKSPACE_COLLECTIONS);assert.equal(saved.tasks[1].detail,'另一设备更新');assert.equal(saved.completedGames.length,2);assert.deepEqual(applyRecordChanges(saved,ops,WORKSPACE_COLLECTIONS),saved);
 const conflict=structuredClone(original);conflict.tasks[0].mediaRecordId='another-game';assert.throws(()=>applyRecordChanges(conflict,ops,WORKSPACE_COLLECTIONS));assert.equal(conflict.completedGames.length,1);
});
