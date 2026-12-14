import test from 'node:test';
import assert from 'node:assert/strict';
import {validWorkspace} from './helpers/session-worker.mjs';
import {validAnnualPlans,planIntersectsYear,shiftPlanDate} from '../annual-plans.mjs';

const plan={id:'learn',title:'英语学习',startDate:'2026-01-01',endDate:'2026-12-31',category:'learning',progress:35,detail:''};
test('annual dates, progress, duplicate IDs and cross-year visibility are validated',()=>{
 assert.equal(validAnnualPlans([plan]),true);assert.equal(validWorkspace({tasks:[],notes:[],events:[],annualPlans:[plan]}),true);
 for(const patch of [{startDate:'2026-02-30'},{endDate:'2025-12-31'},{progress:101},{progress:2.5},{category:'invalid'},{title:' '},{detail:'x'.repeat(5001)}])assert.equal(validAnnualPlans([{...plan,...patch}]),false);
 assert.equal(validAnnualPlans([plan,plan]),false);assert.equal(planIntersectsYear({...plan,startDate:'2025-12-01'},2026),true);assert.equal(planIntersectsYear(plan,2027),false);
 assert.equal(shiftPlanDate('2028-02-28',1),'2028-02-29');assert.equal(shiftPlanDate('2026-12-31',1),'2027-01-01');
});
