import test from 'node:test';
import assert from 'node:assert/strict';
import {MAINTENANCE_FREQUENCIES,validMaintenanceFrequency,nextMaintenanceDate} from '../maintenance-schedule.mjs';
import {validWorkspace} from './helpers/session-worker.mjs';

const device={id:'device-1',title:'演示设备',location:'',detail:'',lastDate:'2026-10-31',nextDate:'2026-11-30'};
test('maintenance day/week/month calculation preserves valid dates across month ends and leap years',()=>{
 assert.equal(nextMaintenanceDate('2026-12-31','daily'),'2027-01-01');
 assert.equal(nextMaintenanceDate('2026-10-31','weekly'),'2026-11-07');
 assert.equal(nextMaintenanceDate('2026-01-31','monthly'),'2026-02-28');
 assert.equal(nextMaintenanceDate('2028-01-31','monthly'),'2028-02-29');
 assert.equal(nextMaintenanceDate('2026-10-31','monthly'),'2026-11-30');
 assert.equal(nextMaintenanceDate('2026-12-15','monthly'),'2027-01-15');
 for(const date of ['2026-02-30','not-a-date','2026-2-01',''])assert.equal(nextMaintenanceDate(date,'monthly'),'');
 assert.equal(nextMaintenanceDate('2026-10-31','none'),'');
 assert.equal(nextMaintenanceDate('9999-12-31','daily'),'');
});
test('maintenance accepts legacy records and only the four supported optional frequency values',()=>{
 const blank={tasks:[],notes:[],events:[]};assert(validWorkspace({...blank,maintenance:[device]}));
 for(const frequency of Object.keys(MAINTENANCE_FREQUENCIES))assert(validWorkspace({...blank,maintenance:[{...device,frequency}]}));
 for(const frequency of [null,42,'yearly','constructor',{},[]]){assert(!validMaintenanceFrequency(frequency));assert(!validWorkspace({...blank,maintenance:[{...device,frequency}]}));}
});
