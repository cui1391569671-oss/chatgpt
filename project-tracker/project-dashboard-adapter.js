/* exported refreshProjectDashboard */
const projectDashboardCards=[
 {key:'favorites',title:'收藏',metrics:[['total','收藏总数'],['recent','近 7 天新增']],url:'https://app.notion.com/p/43d3de2e783781eea506c07a92722491'},
 {key:'dida',title:'滴答清单',metrics:[['pending','未完成'],['overdue','已逾期']],url:'https://dida365.com/webapp/'},
 {key:'dingtalk',title:'钉钉催办',metrics:[['reminders','最近延期通知'],['unclosed','未关闭问题']],url:'https://im.dingtalk.com/'},
 {key:'english',title:'英语',metrics:[['words','词汇'],['grammar','语法']],url:'https://docs.google.com/spreadsheets/d/1oXdYD6Lf5E3d2mgv8Lt7DP_cS9r0PJyAUZuhz5kY_fY/edit'}
];
let projectDashboardSnapshot=null,projectDashboardLoading=false,projectDashboardError=false;
function dashboardTime(value){
 if(!value)return '未记录';
 return new Date(value).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
}
function dashboardChart(card,data){
 const metrics=data?.metrics;
 const states={success:'成功',failure:'失败',unknown:'未核验',inactive:'已停用'};
 if(card.key==='dingtalk'){
  const jobs=data?.jobs||[];
  if(!jobs.length)return '<div class="dashboard-chart dashboard-chart-empty">暂无运行数据</div>';
  const counts=Object.entries(states).map(([state,label])=>({state,label,count:jobs.filter(job=>job.state===state).length})).filter(item=>item.count>0);
  const segments=jobs.map(job=>'<span data-state="'+esc(job.state)+'"></span>').join('');
  const legend=counts.map(item=>'<span><i data-state="'+item.state+'"></i>'+item.label+' '+item.count+'</span>').join('');
  return '<figure class="dashboard-chart"><div class="dashboard-segments" aria-hidden="true">'+segments+'</div><div class="dashboard-chart-legend">'+legend+'</div></figure>';
 }
 if(card.key==='favorites'||card.key==='dida'){
  const total=metrics?.[card.metrics[0][0]],part=metrics?.[card.metrics[1][0]];
  if(total==null||part==null||part>total)return '<div class="dashboard-chart dashboard-chart-empty">暂无占比数据</div>';
  const caption=card.key==='favorites'?'近 7 天新增占比':'逾期待办占比';
  const percent=total?Math.round(part/total*100):null;
  const kind=card.key==='dida'?'overdue':'recent';
  return '<figure class="dashboard-chart"><figcaption>'+caption+'<strong>'+(percent===null?'—':percent+'%')+'</strong></figcaption><progress class="dashboard-progress" data-kind="'+kind+'" aria-label="'+caption+'" max="'+Math.max(1,total)+'" value="'+part+'"></progress></figure>';
 }
 // These four colors come from the source spreadsheet's proficiency SPARKLINE formula.
 const levels=[['不会','#D85C55'],['认识','#DC9A28'],['熟练','#5474D8'],['已掌握','#389C68'],['未分类','var(--semantic-surface-muted)']];
 const rows=card.metrics.map(([key,label])=>{
  const counts=data?.levels?.[key],total=metrics?.[key];
  const available=Array.isArray(counts)&&counts.length===levels.length&&counts.reduce((sum,count)=>sum+count,0)===total;
  const description=available?levels.map(([name],i)=>name+' '+counts[i]).join('，'):'暂无熟练度数据';
  const segments=available&&total?levels.map(([name,color],i)=>counts[i]?'<span style="flex-grow:'+counts[i]+';background:'+color+'" title="'+esc(name+' '+counts[i])+'"></span>':'').join(''):'';
  return '<div class="dashboard-bar-row"><span>'+esc(label)+'</span><div class="dashboard-level-bar" role="img" aria-label="'+esc(label+'：'+description)+'" title="'+esc(description)+'">'+segments+'</div><strong>'+esc(total??'—')+'</strong></div>';
 });
 const showUnknown=card.metrics.some(([key])=>data?.levels?.[key]?.[4]>0);
 const legend=levels.slice(0,showUnknown?5:4).map(([label,color])=>'<span><i style="background:'+color+'"></i>'+label+'</span>').join('');
 return '<figure class="dashboard-chart">'+rows.join('')+'<div class="dashboard-chart-legend">'+legend+'</div></figure>';
}
function paintProjectDashboard(){
 const host=document.getElementById('projectDashboard');
 if(!host)return;
 const snapshot=projectDashboardSnapshot;
 const stale=snapshot&&Date.now()-Date.parse(snapshot.observedAt)>86400000;
 const status={success:'成功',failure:'失败',unknown:'未核验',inactive:'已停用'};
 const failureCount=snapshot?Object.values(snapshot.projects).filter(p=>p.jobs.some(j=>j.state==='failure')).length:null;
 const body=projectDashboardCards.map(card=>{
  const data=snapshot?.projects[card.key];
  const jobs=data?.jobs||[];
  const items=card.metrics.map(([key,label])=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(data?.metrics[key]??'—')+'</dd></div>').join('');
  const rows=jobs.length?jobs.map(job=>'<li><span>'+esc(job.label)+'</span><span class="dashboard-job-result" data-state="'+esc(job.state)+'">'+esc(status[job.state])+'</span><time>'+esc(dashboardTime(job.at))+'</time></li>').join(''):'<li class="dashboard-muted">暂无运行状态</li>';
  return '<article class="project-dashboard-card"><header><div class="dashboard-card-title"><img class="dashboard-brand-icon" src="'+projectDashboardIcons[card.key]+'" alt="" width="30" height="30"><h2>'+esc(card.title)+'</h2></div><a class="site-home-link" href="'+esc(card.url)+'" target="_blank" rel="noopener noreferrer">打开来源 ↗</a></header><dl>'+items+'</dl>'+dashboardChart(card,data)+'<ul>'+rows+'</ul></article>';
 }).join('');
 const update=snapshot?'更新于 '+dashboardTime(snapshot.observedAt)+(stale?' · 数据已过期':''):projectDashboardLoading?'正在读取数据…':'暂无采集数据';
 host.innerHTML='<div class="dashboard-toolbar"><span>'+esc(update)+'</span><div>'+ (failureCount===null?'':'<span class="dashboard-alert">'+failureCount+' 个项目存在失败记录</span>')+'<button class="btn" data-dashboard-refresh '+(projectDashboardLoading?'disabled':'')+'>刷新</button></div></div>'+(projectDashboardError?'<p role="alert" class="form-error">'+(snapshot?'读取失败，显示最近一次数据。':'读取失败。')+'请重试。</p>':'')+'<div class="project-dashboard-grid">'+body+'</div>';
}
async function refreshProjectDashboard(force=false){
 if(view!=='home'||scope!=='work'||!ready||projectDashboardLoading||document.hidden||!document.getElementById('projectDashboard'))return;
 if(!force&&projectDashboardSnapshot){paintProjectDashboard();return;}
 projectDashboardLoading=true;paintProjectDashboard();
 try{const r=await fetch('/api/project-dashboard',{cache:'no-store'});if(!r.ok)throw Error('读取失败');projectDashboardSnapshot=await r.json();projectDashboardError=false;}
 catch{projectDashboardError=true;}
 finally{projectDashboardLoading=false;paintProjectDashboard();}
}
document.addEventListener('click',event=>{if(event.target.closest('[data-dashboard-refresh]'))refreshProjectDashboard(true);});
setInterval(()=>refreshProjectDashboard(true),60000);
new MutationObserver(records=>{
 if(records.some(record=>Array.from(record.addedNodes).some(node=>node.nodeType===1&&(node.id==='projectDashboard'||node.querySelector?.('#projectDashboard')))))refreshProjectDashboard();
}).observe(document.getElementById('content'),{childList:true,subtree:true});
