import {WorkspacePageActionBar} from './components/workspace-page-action-bar';
import {WorkspaceAssistant} from './workspace-assistant';
import {WorkspaceOcean} from './workspace-ocean';
import {workspacePageMeta,workspaceNavigation,workspaceSiteNavigation} from './workspace-page-meta.mjs';
import {WorkspaceNavigation} from './components/workspace-navigation';
import {AnimateUIProvider} from '@animate-ui/react/provider';
import {HomeOverdueCard} from './components/home-overdue-card';
import {useWorkspaceMotionOff} from '@/workspace-motion-policy';
// Adapted from satnaing/shadcn-admin AppSidebar, NavGroup, TeamSwitcher and Header (MIT).
import {useState, useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {Button} from '@/components/ui/button';
import {WorkspaceMotionRuntime} from './workspace-personal';
import {Dialog,DialogContent,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Command,CommandInput,CommandList,CommandEmpty,CommandGroup,CommandItem} from '@/components/ui/command';
import {DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuItem, DropdownMenuSeparator} from '@/components/ui/dropdown-menu';
import { CalendarDays, CheckSquare, NotebookPen, FolderOpen, BookOpen, Dumbbell, Shirt, Wrench, Clapperboard, UserRound, Home, X, CircleHelp, Sparkles, LayoutDashboard, FileSpreadsheet, Calculator, Truck} from 'lucide-react';
const workNavigationIcons={home:LayoutDashboard,drive:FileSpreadsheet,projectBudget:Calculator,projectShipping:Truck};
function WorkNavigation({bridge,snapshot,accountMenu}){
 const entries=[['work','home'],...workspaceSiteNavigation('work').flatMap(group=>group.items)];
 return <nav className='wb-work-rail' aria-label='主导航'>
  <a className='wb-work-brand' href='/work' onClick={event=>{event.preventDefault();bridge.navigate('home');}}><img src='/favicon.svg?v=workbench-daylight-1' width={32} height={32} alt=''/><span>工作台</span></a>
  <div className='wb-work-links'>{entries.map(([space,id])=>{const Icon=workNavigationIcons[id]||FolderOpen;return <a key={id} href={'/'+space+'?view='+id} aria-current={snapshot.view===id?'page':undefined} className='wb-work-link' onClick={event=>{if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();bridge.navigate(id);}}><Icon size={19} aria-hidden='true'/><span>{workspacePageMeta(space,id).label}</span></a>;})}</div>
  <div className='wb-work-account'>{accountMenu}</div>
 </nav>;
}
const pageIcons={home:Home,tasks:CheckSquare,today:CheckSquare,drive:FolderOpen,notes:NotebookPen,photographyNotes:NotebookPen,calendar:CalendarDays,annualPlans:CalendarDays,checkins:CheckSquare,vocabulary:BookOpen,fitness:Dumbbell,completedGames:Clapperboard,beauty:Sparkles,wardrobe:Shirt,maintenance:Wrench};
const navigationGroups=scope=>workspaceNavigation(scope).map(group=>({...group,items:group.views.map(id=>[id,workspacePageMeta(scope,id).label,pageIcons[id]||Home] as const)}));
function ShellHeader({bridge,snapshot,actions}){
 const reduceMotion=useWorkspaceMotionOff();
 const [searchOpen,setSearchOpen]=useState(false),[query,setQuery]=useState(''),[accountOpen,setAccountOpen]=useState(false);
 const accountNext=useRef<null|(()=>void)>(null);
 const queueAccountAction=(action:()=>void)=>{accountNext.current=action;setAccountOpen(false);};
 const afterAccountClose=(event:Event)=>{const action=accountNext.current;if(action){event.preventDefault();accountNext.current=null;requestAnimationFrame(action);}};
 const groups=[...navigationGroups(bridge.scope),{title:'帮助',items:[['help',workspacePageMeta(bridge.scope,'help').label,CircleHelp] as const]}];
 const openSearch=()=>{if(bridge.canLeave()===false)return;setQuery('');setSearchOpen(true);};
 useEffect(()=>{const handler=event=>{if(event.isComposing||event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable=true]'))return;if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();openSearch();}};window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);},[bridge]);
 const page=workspacePageMeta(bridge.scope,snapshot.view);
 useEffect(()=>{document.title=page.title;},[page.title]);
 const [recent,setRecent]=useState<string[]>([]);
 useEffect(()=>{try{const key='workbench-recent-'+bridge.scope;const next=[snapshot.view,...JSON.parse(localStorage.getItem(key)||'[]').filter(id=>id!==snapshot.view)].slice(0,4);localStorage.setItem(key,JSON.stringify(next));setRecent(next);}catch{setRecent([]);}},[snapshot.view,bridge.scope]);
 const accountMenu=<div className='wb-topbar-actions'><WorkspaceAssistant scope={bridge.scope}/><DropdownMenu variant='topbar' open={accountOpen} onOpenChange={setAccountOpen}><DropdownMenuTrigger asChild><Button size='icon' variant='ghost' className='wb-icon-button wb-account-trigger' aria-label='账号菜单' title='账号菜单'><UserRound size={18}/></Button></DropdownMenuTrigger><DropdownMenuContent align='end' className='wb-nav-menu' onCloseAutoFocus={afterAccountClose}><DropdownMenuLabel>我的账号</DropdownMenuLabel><DropdownMenuItem onSelect={()=>queueAccountAction(()=>{document.querySelector<HTMLButtonElement>('.wb-account-trigger')?.focus();bridge.account();})}>个人中心</DropdownMenuItem><DropdownMenuSeparator/><DropdownMenuItem aria-current={snapshot.view==='help'?'page':undefined} onSelect={event=>{if(snapshot.view==='help')return;if(bridge.canLeave()===false){event.preventDefault();return;}queueAccountAction(()=>bridge.navigate('help'));}}><CircleHelp size={16} aria-hidden='true'/>帮助</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>;
 return <AnimateUIProvider reducedMotion={reduceMotion?'always':'user'}>{bridge.scope!=='work'&&<WorkspaceOcean/>}<div className='wb-topbar' role='banner'>{bridge.scope==='work'?<WorkNavigation bridge={bridge} snapshot={snapshot} accountMenu={accountMenu}/>:<div className='wb-navigation-row'><WorkspaceNavigation bridge={bridge} snapshot={snapshot} accountMenu={accountMenu}/></div>}<div className='wb-page-row' hidden={bridge.scope!=='work'&&snapshot.view==='home'}>{bridge.scope==='work'&&<h1 className='wb-work-title'>{page.label}</h1>}<div className='wb-page-actions-mount' hidden={bridge.scope==='work'&&snapshot.view==='home'}><WorkspacePageActionBar actions={actions} view={snapshot.view}/></div></div></div>
 <Dialog open={searchOpen} onOpenChange={setSearchOpen}><DialogContent className='wb-command-dialog' showCloseButton={false} returnFocus={()=>document.querySelector<HTMLButtonElement>('.wb-account-trigger')}> <DialogTitle className='sr-only'>搜索页面</DialogTitle><DialogDescription className='sr-only'>输入页面名称，通过方向键和回车选择。</DialogDescription><Command label='页面搜索' data-ui-owner='command' onKeyDownCapture={event=>{if(event.nativeEvent.isComposing&&event.key==='Enter'){event.preventDefault();event.stopPropagation();}}}><div className='wb-command-input'><CommandInput aria-label='搜索工作台页面' placeholder='搜索页面…' value={query} onValueChange={setQuery}/>{query&&<button className='wb-command-clear' aria-label='清空页面搜索' onClick={event=>{setQuery('');event.currentTarget.parentElement.querySelector('input')?.focus();}}><X size={16}/></button>}</div><CommandList label='页面搜索结果'><CommandEmpty>没有找到页面，请尝试其他名称。</CommandEmpty>{!query&&recent.length>1&&<CommandGroup heading='最近访问'>{recent.filter(id=>id!==snapshot.view).map(id=>{const item=groups.flatMap(g=>g.items).find(x=>x[0]===id);return item&&<CommandItem key={'recent-'+id} value={'最近 '+item[1]} onSelect={()=>{setSearchOpen(false);bridge.navigate(id);}}>{String(item[1])}</CommandItem>;})}</CommandGroup>}{groups.map(group=><CommandGroup heading={group.title} key={group.title}>{group.items.map(([id,label,Icon])=><CommandItem key={id} value={label} onSelect={()=>{setSearchOpen(false);bridge.navigate(id);}}><Icon size={16}/><span>{label}</span></CommandItem>)}</CommandGroup>)}</CommandList></Command></DialogContent></Dialog>
 {snapshot.view==='home'&&document.getElementById('workspaceHomeReminders')&&createPortal(<HomeOverdueCard items={snapshot.overdue} loading={snapshot.remindersLoading} loaded={snapshot.remindersLoaded} error={snapshot.remindersError} disabled={!snapshot.ready||snapshot.busy} onOpen={bridge.openReminder} onRefresh={bridge.refreshReminders}/>,document.getElementById('workspaceHomeReminders')!)}
 </AnimateUIProvider>;
}
function WorkspaceShell({bridge,controller,header,actions}){
 const [snapshot,setSnapshot]=useState(bridge.snapshot());
 controller.update=()=>setSnapshot(bridge.snapshot());
 return <><WorkspaceMotionRuntime/>{createPortal(<ShellHeader bridge={bridge} snapshot={snapshot} actions={actions}/>,header)}</>;
}
export const workspaceShell={mount(node,header,bridge,actions){const controller={};createRoot(node).render(<WorkspaceShell bridge={bridge} controller={controller} header={header} actions={actions}/>);return controller;}};

window.WorkspaceShell=workspaceShell;
