import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('./workbench.html',import.meta.url),'utf8');
test('unlocking the workspace retains business-disabled actions while enabling available ones',()=>{
 const make=held=>({disabled:held,closest:()=>null,hasAttribute:name=>name==='data-disabled-when-idle'&&held});
 const protectedAction=make(true),availableAction=make(false),add={},submit={},segment={dataset:{}};
 const sandbox={renderNotifications(){},$:(id)=>id==='add'?add:submit,document:{querySelectorAll:selector=>selector==='[data-workspace-segment]'?[segment]:[protectedAction,availableAction]}};
 vm.createContext(sandbox);vm.runInContext('let busy=false;const ready=true,conflict=false;'+page.match(/^function setBusy\(value\).*$/m)[0],sandbox);
 sandbox.setBusy(true);assert.equal(protectedAction.disabled,true);assert.equal(availableAction.disabled,true);
 assert.equal(segment.dataset.segmentDisabled,'true');
 sandbox.setBusy(false);assert.equal(protectedAction.disabled,true);assert.equal(availableAction.disabled,false);
 assert.equal(segment.dataset.segmentDisabled,'false');
});
test('retired calendar adapter contains no DingTalk polling entry points',()=>{
 const adapter=readFileSync(new URL('./calendar-adapter.js',import.meta.url),'utf8');
 assert.doesNotMatch(adapter,/\/api\/dingtalk-calendar|startDingtalkRefresh|refreshDingtalkCalendar/);
});
