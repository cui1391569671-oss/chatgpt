import test from 'node:test';
import assert from 'node:assert/strict';
import {dailySentence} from '../daily-sentence.mjs';

const words=[{example:'Keep moving forward.\nTake your time.'},{example:'We can do this.'}];
test('Beijing midnight rotates the sentence, while refresh and input order stay stable',()=>{
 const before=dailySentence(words,'2026-11-12T15:59:59Z'),after=dailySentence(words,'2026-11-12T16:00:00Z');
 assert.equal(before.date,'2026-11-12');assert.equal(after.date,'2026-11-13');assert.notEqual(before.sentence,after.sentence);
 assert.deepEqual(before,dailySentence([...words].reverse(),'2026-11-12T00:01:00Z'));
 assert.equal(new Set([12,13,14].map(day=>dailySentence(words,`2026-11-${day}T00:00:00Z`).sentence)).size,3);
});
test('examples are deduplicated without requiring translations or changing learning records',()=>{
 const input=[{example:'  Keep moving forward.\nKEEP moving forward! ',mastered:true},{example:'只有中文'},{example:7},null];const snapshot=JSON.stringify(input);
 assert.equal(dailySentence(input).sentence,'KEEP moving forward!');assert.equal(JSON.stringify(input),snapshot);
 for(const value of [[],null,[{word:'forward',meaning:'向前'}]])assert.equal(dailySentence(value).sentence,null);
});
