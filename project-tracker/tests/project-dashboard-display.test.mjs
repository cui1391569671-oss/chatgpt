import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const source=read('project-dashboard-adapter.js');
const iconLine=read('workbench.html').split('\n').find(line=>line.startsWith('const projectAutomationIcons='));
const projectAutomationIcons=JSON.parse(iconLine.slice('const projectAutomationIcons='.length,-1));
function render(snapshot,automationSnapshot=null){
 const host={innerHTML:''};
 const context=vm.createContext({document:{getElementById:()=>host,addEventListener(){}},setInterval(){},MutationObserver:class{observe(){}},esc,projectDashboardIcons:{dingtalk:'ding.png',english:'english.svg'},projectAutomationIcons,snapshot,automationSnapshot});
 vm.runInContext(source+'\nprojectDashboardSnapshot=snapshot;workAutomationSnapshot=automationSnapshot;paintProjectDashboard();',context);
 return host.innerHTML;
}
const retired={favorites:{metrics:{total:12,recent:3},jobs:[{label:'收藏同步',state:'failure',at:null}]},dida:{metrics:{pending:8,overdue:2},jobs:[{label:'滴答同步',state:'failure',at:null}]}};
const snapshot={observedAt:new Date().toISOString(),projects:{...retired,dingtalk:{metrics:{reminders:1,unclosed:2},jobs:[{label:'延期催办',state:'success',at:null}]},english:{metrics:{words:10,grammar:3},jobs:[],levels:{words:[1,2,3,4,0],grammar:[0,1,1,1,0]}}}};
test('workbench renders only DingTalk and English, preserving their data and excluding retired failures',()=>{
 const html=render(snapshot);
 assert.equal((html.match(/<article class="project-dashboard-card" data-project="(?:dingtalk|english)">/g)||[]).length,2);
 assert.match(html,/<h2>钉钉催办<\/h2>/);
 assert.match(html,/<h2>英语<\/h2>/);
 assert.match(html,/最近延期通知<\/dt><dd>1<\/dd>/);
 assert.match(html,/未关闭问题<\/dt><dd>2<\/dd>/);
 assert.match(html,/词汇<\/dt><dd>10<\/dd>/);
 assert.match(html,/语法<\/dt><dd>3<\/dd>/);
 assert.match(html,/延期催办/);
 assert.match(html,/已掌握 4/);
 assert.doesNotMatch(html,/Notion|滴答|收藏|逾期待办|dida365|app\.notion/);
 assert.match(html,/待核验/);
 assert.match(html,/data-dashboard-refresh/);
 assert.equal(Object.keys(snapshot.projects).length,4);
});
test('retained project failures still count; loading and empty states keep only two cards',()=>{
 const modified=structuredClone(snapshot);
 modified.projects.dingtalk.jobs[0].state='failure';
 assert.match(render(modified),/1 个项目存在失败记录/);
 const html=render(null);
 assert.equal((html.match(/<article class="project-dashboard-card" data-project="(?:dingtalk|english)">/g)||[]).length,2);
 assert.doesNotMatch(html,/收藏|滴答/);
 assert.match(html,/暂无采集数据/);
});
test('overview success rate uses only verified active jobs and leaves missing data unknown',()=>{
 const modified=structuredClone(snapshot);
 modified.projects.english.jobs=[{label:'词汇整理',state:'failure',at:null},{label:'待核验',state:'unknown',at:null},{label:'停用任务',state:'inactive',at:null}];
 const html=render(modified);
 assert.match(html,/dashboard-hero-count">1<span> \/ 2<\/span>/);
 assert.match(html,/dashboard-rate:0\.5turn/);
 assert.match(html,/<strong>50<small>%<\/small><\/strong>/);
 assert.match(html,/1 个项目存在失败记录/);
 assert.match(render(null),/dashboard-ring-text"><strong>—<\/strong>/);
});
test('work automation panel separates failed runs, no-push checks, and verified deliveries',()=>{
 const data={observedAt:new Date().toISOString(),automations:[{id:'weekly-issues',label:'每周问题提醒',frequency:'每周一 09:00',source:'aliyun',kind:'push',state:'failure',at:null,nextAt:null,lastPush:{state:'success',at:new Date().toISOString()}},{id:'task-completion',label:'完成通知',source:'aliyun',kind:'push',state:'no_update',at:null,nextAt:null},{id:'weekly-report',label:'每周周报推送',source:'aliyun',kind:'push',state:'scheduled',at:null,nextAt:null}]};
 const html=render(snapshot,data);
 assert.match(html,/工作定时推送/);assert.match(html,/推送频次/);assert.match(html,/<img class="automation-task-icon" src="ding.png" alt="钉钉"/);assert.match(html,/class="automation-task-icon"[^>]*alt="Teambition"/);assert.equal((html.match(/class="automation-task-icon"/g)||[]).length,3);assert.match(html,/每周一 09:00/);assert.match(html,/未采集/);assert.match(html,/1 项定时任务执行失败/);assert.match(html,/无需推送/);assert.match(html,/待首次运行/);assert.match(html,/已投递/);
 assert.match(html,/dashboard-hero-count">0<span> \/ 1<\/span>/);
 const stale={...data,observedAt:'2000-01-01T00:00:00Z'};assert.match(render(snapshot,stale),/运行状态已过期/);
});
test('generated workbench dashboard embeds the two-card source and only active icons',()=>{
 const block=read('workbench.html').match(/\/\* PROJECT_DASHBOARD_START \*\/[\s\S]*?\/\* PROJECT_DASHBOARD_END \*\//)[0];
 assert.ok(block.includes(source));
 const iconLine=block.split('\n').find(line=>line.startsWith('const projectDashboardIcons='));
 const icons=JSON.parse(iconLine.slice('const projectDashboardIcons='.length,-1));
 assert.deepEqual(Object.keys(icons),['dingtalk','english']);
 assert.deepEqual(Object.keys(projectAutomationIcons),['teambition','dida','workbench']);
 assert.ok(projectAutomationIcons.teambition.startsWith('data:image/png;base64,'));
 assert.ok(projectAutomationIcons.dida.startsWith('data:image/png;base64,'));
 assert.ok(projectAutomationIcons.workbench.startsWith('data:image/svg+xml;base64,'));
});
