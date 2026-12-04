import {whenWorkspaceToolbarReady} from '../../workspace-toolbar-host.js';
import {createCalendarFormFocus} from './form-focus.js';
import {createCalendarTimeSelect} from './time-select.js';
const calendarTimeSelect=createCalendarTimeSelect();
import {useEventGesture,EventBar,GestureScope} from './event-gesture.jsx';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {IlamyCalendar,useIlamyCalendarContext,defaultTranslations,dayjs} from '@ilamy/calendar';
import {recurrencePlugin} from '@ilamy/calendar/plugins/recurrence';
import {createAgendaView} from '@ilamy/calendar/plugins/agenda';
import {CalendarAgenda} from './agenda.jsx';
import {dragToCreatePlugin} from '@ilamy/calendar/plugins/drag-to-create';
import zhCN from 'dayjs/locale/zh-cn';
// Keep locale week boundaries aligned with the calendar's Sunday-first columns.
dayjs.locale({...zhCN,weekStart:0},null,true);
import {eventTextColor} from './colors.js';
import {Attachments} from './attachments.jsx';
import {enhanceFileInput} from '../../file-trigger.js';
import {legacyRule} from './records.js';
import {validCalendarRule,ruleOccurrencesOn} from './recurrence-core.js';
const translations={...defaultTranslations,today:'今天',create:'创建',new:'新建',update:'保存',delete:'删除',cancel:'取消',export:'导出',previous:'上一段时间',next:'下一段时间',event:'日程',events:'日程',newEvent:'新日程',title:'标题',description:'备注',location:'地点',allDay:'全天',startDate:'开始日期',endDate:'结束日期',startTime:'开始时间',searchTime:'选择时间…',endTime:'结束时间',color:'颜色',createEvent:'新建日程',editEvent:'编辑日程',addNewEvent:'选择日程时间并填写内容，时间均为北京时间。',editEventDetails:'修改日程内容，时间均为北京时间。',eventTitlePlaceholder:'日程标题（可选）',eventDescriptionPlaceholder:'备注（可选）',eventLocationPlaceholder:'地点或会议链接（可选）',repeat:'重复',repeats:'重复',customRecurrence:'自定义重复',frequency:'频率',everyWeekday:'每个工作日',weeklyOn:'每周',monthlyOnDay:'每月日期',monthlyOnThe:'每月第几个星期',first:'第一个',second:'第二个',third:'第三个',fourth:'第四个',last:'最后一个',daily:'每天',weekly:'每周',monthly:'每月',yearly:'每年',interval:'间隔',repeatOn:'重复星期',never:'永不',count:'次数',every:'每隔',ends:'结束',after:'重复次数',occurrences:'次',on:'截止日期',editRecurringEvent:'修改重复日程',deleteRecurringEvent:'删除重复日程',editRecurringEventQuestion:'是重复日程，要修改哪些日期？',deleteRecurringEventQuestion:'是重复日程，要删除哪些日期？',thisEvent:'仅本次日程',thisEventDescription:'只修改这一次',thisAndFollowingEvents:'本次及之后日程',thisAndFollowingEventsDescription:'修改本次及之后的安排',allEvents:'整组日程',allEventsDescription:'修改整组重复日程',onlyChangeThis:'只修改这一次',changeThisAndFuture:'修改本次及之后的安排',changeEntireSeries:'修改整组日程',onlyDeleteThis:'只删除这一次',deleteThisAndFuture:'删除本次及之后的安排',deleteEntireSeries:'删除整组日程',month:'月',week:'周',day:'日',year:'年',agenda:'列表',agendaNoEvents:'这段时间没有安排',more:'更多',resources:'资源',resource:'资源',selectResource:'选择资源',time:'时间',date:'日期',noResourcesVisible:'没有可见资源',addResourcesOrShowExisting:'请添加或显示资源'};
const agendaView=createAgendaView({window:'week'});
const plugins=[recurrencePlugin(),dragToCreatePlugin()];
function reviveRule(rule){if(!rule)return undefined;return {...rule,dtstart:new Date(rule.dtstart),...(rule.until?{until:new Date(rule.until)}:{})};}
function entries(options){
 const theme=getComputedStyle(document.documentElement),palette=name=>theme.getPropertyValue(name).trim();
 const sourceColors={tasks:{text:palette('--semantic-success-text'),background:palette('--semantic-success-subtle')},projects:{text:palette('--semantic-warning-text'),background:palette('--semantic-warning-subtle')}};
 const events=options.events.map(event=>({id:event.id,title:event.title,start:dayjs.tz(event.start,'Asia/Shanghai'),end:dayjs.tz(event.end||event.start,'Asia/Shanghai').add(event.end?0:60,'minute'),description:event.detail||'',location:event.location||'',allDay:!!event.allDay,rrule:reviveRule(event.rrule||legacyRule(event)),exdates:event.exdates,recurrenceId:event.recurrenceId,uid:event.uid,color:eventTextColor(event.backgroundColor||'#4464d9'),backgroundColor:event.backgroundColor||'#4464d9',data:{done:!!event.done,images:event.images||[]}}));
 for(const [source,list,dateKey] of [['tasks',options.tasks,'dueDate'],['projects',options.issues,'date']])for(const item of list){const start=dayjs.tz(item[dateKey]+'T00:00','Asia/Shanghai');events.push({id:'source:'+source+':'+(item.id||item.project+item.title+item.date),title:(source==='tasks'?(item.done?'已完成 · ':'待办 · '):'项目 · ')+(source==='projects'?options.projectName(item.project)+' · ':'')+item.title,start,end:start.endOf('day'),allDay:true,color:sourceColors[source].text,backgroundColor:sourceColors[source].background,description:item.detail||'',data:{source,recordId:item.id,done:!!item.done}});}
 for(const item of options.externalEvents||[])events.push({id:'source:dingtalk:'+item.id,title:'钉钉 · '+item.title,start:dayjs.tz(item.start,'Asia/Shanghai'),end:dayjs.tz(item.end,'Asia/Shanghai'),allDay:item.allDay,description:item.detail,location:item.location,color:palette('--semantic-info-text'),backgroundColor:palette('--semantic-info-subtle'),data:{source:'dingtalk',recordId:item.id}});
 return events;
}
function Observer({controller,onEditing,options}){const api=useIlamyCalendarContext();useLayoutEffect(()=>{controller.api=api;onEditing(api.isEventFormOpen);if(!api.isEventFormOpen){controller.formInitial=undefined;controller.formDirty=false;controller.uploading=false;}controller.focus.update(api.isEventFormOpen);bindCalendarControls(document.getElementById('workspaceCalendar'));queueMicrotask(()=>options.onIdle?.());for(const cell of document.querySelectorAll('[class*=ilamy-date-]')){const key=[...cell.classList].find(x=>x.startsWith('ilamy-date-'))?.slice(11),holiday=key&&options.holiday(key);if(holiday){cell.title=holiday.label;cell.dataset.holiday=holiday.name+' · '+(holiday.type==='work'?'班':holiday.type==='rest'?'休':'节');cell.dataset.holidayShort=holiday.type==='work'?'班':holiday.type==='rest'?'休':'节';}}},[api]);return null;}
function PageCalendarHeader({disabled,controller,selectedDay,clearSelection,openSource}){
 const api=useIlamyCalendarContext(),controls=useRef(null);
 const latest=useRef(null);
 const props={date:api.currentDate.format('YYYY-MM-DD'),view:api.view,disabled,onDate:value=>api.setCurrentDate(dayjs.tz(value+'T09:00','Asia/Shanghai')),onView:value=>api.setView(value),previous:()=>api.prevPeriod(),next:()=>api.nextPeriod(),today:()=>{clearSelection();api.today();},create:()=>{controller.focus.capture(document.activeElement);api.openEventForm(selectedDay?{start:selectedDay.hour(9),end:selectedDay.hour(10)}:undefined);}};
 latest.current=props;
 useLayoutEffect(()=>{
  const stopWaiting=whenWorkspaceToolbarReady(host=>{controls.current=window.WorkspaceCalendarControls.mount(host,latest.current);});
  return()=>{stopWaiting();const current=controls.current;controls.current=null;if(current)queueMicrotask(()=>current.dispose());};
 },[]);
 useLayoutEffect(()=>{controls.current?.update(props);});
 const panel=document.getElementById('calendarSelectedDay');
 useLayoutEffect(()=>{
  if(!panel)return;
  panel.hidden=!selectedDay;
  const today=panel.nextElementSibling;
  if(today)today.hidden=!!selectedDay;
  return()=>{panel.hidden=true;if(today)today.hidden=false;};
 },[panel,selectedDay]);
 if(!panel||!selectedDay)return null;
 const events=api.getEventsForDateRange(selectedDay,selectedDay.endOf('day'));
 return createPortal(<section className="calendar-today-panel">
  <header className="card-head"><h2>{selectedDay.format('M月D日')} · 当日安排</h2><button type="button" className="btn" onClick={clearSelection}>返回今日安排</button></header>
  {events.length?<ul>{events.map(event=><li key={event.id+'-'+event.start.valueOf()}><button type="button" className="btn" onClick={()=>{
   if(event.data?.source){openSource(event.data.source,event.data.recordId);return;}
   controller.focus.capture(document.activeElement);api.openEventForm(event);
  }}>{event.allDay?'全天':event.start.tz('Asia/Shanghai').format('HH:mm')} · {event.title}</button></li>)}</ul>:<p>当天暂无日程，可用工具栏的加号添加。</p>}
 </section>,panel);
}
function CalendarFormState({context,controller,scope}){
 useLayoutEffect(()=>{
  const current=JSON.stringify(context.event);
  if(controller.formInitial===undefined)controller.formInitial=current;
  controller.formDirty=current!==controller.formInitial;
 });
 return <Attachments {...context} scope={scope} onPending={value=>{controller.uploading=value;}} onFormReady={form=>{
  const snapshot=()=>JSON.stringify([...new FormData(form)].filter(([,value])=>typeof value==='string'));
  const initial=snapshot();
  controller.formCheck=()=>form.isConnected&&snapshot()!==initial;
 }}/>;
}
function CalendarApp({options,controller}){
 const [selectedDay,setSelectedDay]=useState(null);
 const gesture=useEventGesture(controller);controller.onGestureIdle=()=>options.onIdle?.();
 const appPlugins=useMemo(()=>[...plugins,
  {name:'workbench-agenda',views:[{...agendaView,component:()=><CalendarAgenda openSource={options.openSource} focus={controller.focus}/>} ]},
  {name:'workbench-images',renderSlot:(name,context)=>name==='event-form'?<CalendarFormState context={context} controller={controller} scope={options.scope}/>:null},
  {name:'workbench-observer',provider:({children})=><><Observer options={options} controller={controller} onEditing={value=>{controller.editing=value;}}/>{children}{React.createElement(GestureScope,{controller})}</>}
 ],[controller]);
 const [events,setEvents]=useState(()=>entries(options)),[pending,setPending]=useState(false),[failure,setFailure]=useState(null);const locked=useRef(false),base=useRef(events);controller.failed=!!failure;controller.pending=pending;useEffect(()=>{if(!pending&&!failure)queueMicrotask(()=>{options.onIdle?.();controller.focus.restore();});},[pending,failure]);
 function restore(){setEvents([...base.current]);}
 async function commit(mutation){
  if(locked.current)return;locked.current=true;setPending(true);setFailure(null);
  try{
   if(mutation.action==='delete'){if(!window.WorkspacePrimitives?.confirm)throw Error('确认组件尚未加载，请稍后重试。');const approved=await window.WorkspacePrimitives.confirm({title:'删除日程',description:'确认删除“'+mutation.event.title+'”'+(mutation.scope?'所选范围内的日程':'这条日程')+'？',action:'删除日程'});if(!approved){restore();return;}}
   const result=await options.persist(mutation);if(!result.ok)throw Error(result.error||'保存失败，请重试。');options.events=result.events;const canonical=entries(options);base.current=canonical;setEvents(canonical);window.WorkspaceFeedback?.show(document.getElementById('toast'),mutation.action==='delete'?'已删除日程':'已保存日程','success');
  }catch(error){restore();setFailure({mutation,error:error.message});}finally{locked.current=false;setPending(false);}
 }
 controller.updateSources=next=>{
  if(locked.current||controller.editing||controller.gesturing||controller.gestureScopeOpen||controller.pending||controller.failed)return false;
  Object.assign(options,next);const canonical=entries(options);
  if(JSON.stringify(base.current)!==JSON.stringify(canonical)){base.current=canonical;setEvents(canonical);}return true;
 };
 controller.updateExternal=items=>controller.updateSources({externalEvents:items});
 controller.open=()=>{if(!pending&&!failure){controller.focus.capture(document.activeElement);controller.api?.openEventForm();}};
 function onMutation(mutation){const normalized=mutation.action==='add'&&!mutation.scope?{...mutation,added:mutation.added.map(event=>({...event,id:crypto.randomUUID()}))}:mutation;commit(normalized);}
 return <div className="ilamy-surface">
 {gesture.preview&&<p role="status" className="ilamy-gesture-preview">{gesture.preview.title}：{gesture.preview.start.format('YYYY-MM-DD')} 至 {gesture.preview.end.format('YYYY-MM-DD')} · 松开保存，Esc 取消</p>}
  {pending&&<p role="status" className="ilamy-status">正在保存日程…</p>}
  {failure&&<section role="alert" className="ilamy-failure"><p>{failure.error} 修改暂留本页，尚未保存：{failure.mutation.event.title}</p><button type="button" onClick={()=>commit(failure.mutation)}>重试保存</button><button type="button" onClick={()=>{setFailure(null);restore();}}>放弃本次修改</button></section>}
  <div className="ilamy-calendar-box" inert={pending||failure?true:undefined}>
   <IlamyCalendar headerComponent={<PageCalendarHeader disabled={!!(pending||failure)} controller={controller} selectedDay={selectedDay} clearSelection={()=>setSelectedDay(null)} openSource={options.openSource}/>} events={events} plugins={appPlugins} initialDate={dayjs.tz((options.anchor||options.selectedDate)+'T09:00','Asia/Shanghai')} initialView={controller.view} locale="zh-cn" translations={translations} timezone="Asia/Shanghai" firstDayOfWeek="sunday" timeFormat="24-hour" slotDuration={30} scrollTime="08:00" dayMaxEvents={3} onCellClick={options.scope==='work'?info=>{setSelectedDay(info.start.tz('Asia/Shanghai').startOf('day'));}:undefined} onEventsChange={onMutation} onViewChange={value=>{if(controller.view!==value)controller.scrollToStart();controller.view=value;}} onDateChange={date=>{const anchor=date.format('YYYY-MM-DD');if(controller.anchor!==anchor)controller.scrollToStart();controller.anchor=anchor;}} renderEvent={(event,segment)=>event.data?.source?<button type="button" title={event.title} aria-label={event.title} className={'ilamy-source-event '+(event.data?.done?'ilamy-completed-event':'')} style={{backgroundColor:event.backgroundColor,color:event.color}} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.preventDefault();e.stopPropagation();options.openSource(event.data.source,event.data.recordId);}}>{!event.allDay&&event.start.tz('Asia/Shanghai').format('HH:mm')+' '}{event.title}</button>:React.createElement(EventBar,{event,segment,controller,gesture})} getCellClassName={info=>{const date=info.start.tz('Asia/Shanghai'),key=date.format('YYYY-MM-DD'),holiday=options.holiday(key);return 'ilamy-date-'+key+(holiday?' ilamy-holiday-'+holiday.type:'');}}/>
  </div>
  <div className="ilamy-reading-tools"><span className="ilamy-help">北京时间</span><button type="button" data-workspace-icon="list" aria-label="查看完整日程列表" disabled={pending||!!failure} onClick={()=>{controller.api?.setView('agenda');controller.scrollToStart();}}>查看完整日程列表</button></div>
 </div>;
}
// Radix renders its own forms/popovers in portals. Scope the library stylesheet to
// the calendar and those portal roots so its utilities never restyle other pages.
function normalizeCalendarControl(element){
 // Remove upstream presentation utilities at the adapter boundary; the shared owner supplies them.
 for(const name of [...element.classList])if(/^(?:(?:sm|md|lg):)?(?:rounded(?:-|$)|h-|min-h-|size-|p[xytrbl]?-|gap-|shadow(?:-|$)|bg-|hover:bg-|hover:text-)/.test(name)||name==='font-normal'||name.startsWith('has-')&&/:p[xy]-/.test(name))element.classList.remove(name);
}
function bindCalendarControls(root){
 for(const input of root.querySelectorAll('input[type=file]'))if(!input.closest('[data-ui-owner]'))enhanceFileInput(input);
 for(const field of root.querySelectorAll('input:not([type=file]):not([type=checkbox]):not([type=hidden]),textarea')){if(field.closest('[data-ui-owner]'))continue;field.dataset.uiControl=field.tagName==='TEXTAREA'?'textarea':'input';normalizeCalendarControl(field);}
 for(const button of root.querySelectorAll('button[data-slot=button],button[data-slot=popover-trigger],button[data-slot=dropdown-menu-trigger],button[data-slot=select-trigger],button[data-slot=color-picker-trigger],button[role=radio],.ilamy-failure button,.ilamy-attachment-list button')){
  if(button.closest('table,[data-ui-owner]')||button.classList.contains('rounded-full'))continue;
  button.dataset.uiControl='button';
  if(button.querySelector('svg')&&!button.textContent.trim())button.dataset.workspaceSize='icon';
  if(button.classList.contains('bg-primary'))button.classList.add('primary');
  normalizeCalendarControl(button);
 }
 for(const close of root.querySelectorAll('button[data-slot=dialog-close]'))close.dataset.uiControl='icon';
 for(const el of root.querySelectorAll('[aria-label],.sr-only')){
  const labels={'Previous month':'上个月','Next month':'下个月','Close':'关闭'};
  if(labels[el.getAttribute('aria-label')])el.setAttribute('aria-label',labels[el.getAttribute('aria-label')]);
  if(el.classList.contains('sr-only')&&labels[el.textContent]){const button=el.closest('button');if(el.textContent==='Close'&&button)button.setAttribute('data-slot','dialog-close');el.textContent=labels[el.textContent];}
 }
 const colors={Blue:'蓝色',Green:'绿色',Red:'红色',Yellow:'黄色',Purple:'紫色',Orange:'橙色',Pink:'粉色',Gray:'灰色',Grey:'灰色',Cyan:'青色',Indigo:'靛蓝色',Teal:'蓝绿色'};
 for(const el of root.querySelectorAll('button,span,[role=option],[role=menuitem]'))for(const node of el.childNodes)if(node.nodeType===3&&colors[node.textContent.trim()])node.textContent=colors[node.textContent.trim()];
}
function markCalendarToday(root){
 const today=dayjs().tz('Asia/Shanghai').locale('zh-cn');
 for(const calendar of root.querySelectorAll('[data-slot=calendar]')){
  // The upstream date grid has day numbers and a month heading, but no full date on its cells.
  const heading=calendar.querySelector(':scope > div > div');
  const days=calendar.querySelectorAll('[role=gridcell][data-outside=false] > button');
  const current=heading?.textContent===today.format('MMMM YYYY')
   ? Array.from(days).find(button=>button.textContent===today.format('D'))
   : undefined;
  const previous=calendar.querySelector('button[aria-current=date]');
  if(previous!==current)previous?.removeAttribute('aria-current');
  current?.setAttribute('aria-current','date');
 }
}
function bindPortal(root){bindCalendarControls(root);calendarTimeSelect.enhance(root);markCalendarToday(root);for(const el of root.querySelectorAll('.sr-only'))if(el.textContent==='Close')el.textContent='关闭';for(const form of root.querySelectorAll('form')){if(form.dataset.ilamyValidation)continue;form.dataset.ilamyValidation='true';form.noValidate=true;for(const [name,max] of [['title',200],['description',5000],['location',500]]){const field=form.elements.namedItem(name);if(field){field.maxLength=max;if(name==='title'){field.required=false;for(const label of field.labels||[])label.textContent='标题（可选）';}}}form.addEventListener('submit',event=>{const title=form.elements.namedItem('title');if(!title)return;let error=form.querySelector('[data-ilamy-error]');if(!error){error=document.createElement('p');error.setAttribute('role','alert');error.dataset.ilamyError='';error.id='ilamy-form-error';error.className='ilamy-validation';form.append(error);}if(title.value.trim().length>200){event.preventDefault();event.stopPropagation();error.textContent='日程标题最多 200 字。';title.setAttribute('aria-invalid','true');title.setAttribute('aria-describedby',error.id);title.focus();}else{error.textContent='';title.removeAttribute('aria-invalid');}},true);}}
const observer=new MutationObserver(records=>{calendarTimeSelect.prune();for(const record of records)for(const node of record.addedNodes){if(!(node instanceof HTMLElement)||!document.getElementById('workspaceCalendar')||node.closest('.ilamy-surface,[data-ui-portal],[data-shell-portal],[data-tasks-portal]')||node.querySelector('[data-ui-portal],[data-shell-portal],[data-tasks-portal]'))continue;const existing=node.closest('[data-ilamy-portal]');if(existing){bindPortal(existing);continue;}let top=node;while(top.parentElement&&top.parentElement!==document.body)top=top.parentElement;if(top.parentElement===document.body&&!top.matches('[data-ui-portal],[data-shell-portal],[data-tasks-portal]')&&(top.matches('[role="dialog"],[data-slot="dialog-overlay"],[data-radix-popper-content-wrapper]')||top.querySelector('[role="dialog"],[role="listbox"],[data-radix-popper-content-wrapper]'))){top.setAttribute('data-ilamy-portal','');if(top.matches('[data-radix-popper-content-wrapper]'))top.style.zIndex='var(--ilamy-popover-layer,90)';const host=document.getElementById('workspaceCalendar');if(host){const theme=getComputedStyle(host);for(const name of ['--ilamy-brand','--ilamy-bg','--ilamy-ink','--ilamy-line'])top.style.setProperty(name,theme.getPropertyValue(name));}bindPortal(top);}}});if(document.body)observer.observe(document.body,{childList:true,subtree:true});else document.addEventListener('DOMContentLoaded',()=>observer.observe(document.body,{childList:true,subtree:true}),{once:true});
window.IlamyCalendarRuntime={validCalendarRule,ruleOccurrencesOn,mount(host,options){
 const root=createRoot(host);
 const narrow=window.matchMedia('(max-width: 640px)');
 const controller={
  api:null,editing:false,pending:false,failed:false,
  view:options.view||(narrow.matches?'agenda':'month'),
  anchor:options.anchor||options.selectedDate,
  scrollToStart(){if(narrow.matches)host.closest('#content')?.scrollTo(0,0);}
 };
 controller.focus=createCalendarFormFocus(host,()=>!controller.pending&&!controller.failed);
 root.render(<CalendarApp options={options} controller={controller}/>);
 controller.dispose=()=>{controller.focus.dispose();root.unmount();calendarTimeSelect.dispose();};
 return controller;
}};
