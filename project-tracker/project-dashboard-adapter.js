/* exported refreshProjectDashboard */
const projectDashboardCards=[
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
 const failureCount=snapshot?projectDashboardCards.filter(card=>snapshot.projects[card.key]?.jobs.some(j=>j.state==='failure')).length:null;
 const monitoredJobs=snapshot?projectDashboardCards.flatMap(card=>snapshot.projects[card.key]?.jobs||[]):[];
 const allSuccessful=projectDashboardCards.every(card=>snapshot?.projects[card.key]?.jobs.length)&&monitoredJobs.every(job=>job.state==='success');
 const successCount=monitoredJobs.filter(job=>job.state==='success').length;
 const verifiedCount=monitoredJobs.filter(job=>job.state==='success'||job.state==='failure').length;
 const rate=verifiedCount?Math.round(100*successCount/verifiedCount):null;
 const summaryState=failureCount?'failure':allSuccessful?'success':'unknown';
 const summaryLabel=snapshot?(failureCount?failureCount+' 个项目存在失败记录':allSuccessful?'运行正常':'待核验'):'暂无采集数据';
 const stats=projectDashboardCards.flatMap(card=>card.metrics.map(([key,label])=>'<div class="dashboard-metric" data-project="'+esc(card.key)+'"><div class="dashboard-metric-source"><img src="'+projectDashboardIcons[card.key]+'" alt="'+esc(card.title)+'" width="24" height="24"></div><dt>'+esc(label)+'</dt><dd>'+esc(snapshot?.projects[card.key]?.metrics[key]??'—')+'</dd></div>')).join('');
 const body=projectDashboardCards.map(card=>{
  const data=snapshot?.projects[card.key];
  const jobs=data?.jobs||[];
  const rows=jobs.length?jobs.map(job=>'<li><span>'+esc(job.label)+'</span><span class="dashboard-job-result" data-state="'+esc(job.state)+'">'+esc(status[job.state])+'</span><time>'+esc(dashboardTime(job.at))+'</time></li>').join(''):'<li class="dashboard-muted">暂无运行状态</li>';
  return '<article class="project-dashboard-card" data-project="'+esc(card.key)+'"><header><div class="dashboard-card-title"><img class="dashboard-brand-icon" src="'+projectDashboardIcons[card.key]+'" alt="" width="30" height="30"><h2>'+esc(card.title)+'</h2></div><a class="site-home-link" href="'+esc(card.url)+'" target="_blank" rel="noopener noreferrer">查看来源 ↗</a></header>'+dashboardChart(card,data)+'<h3 class="dashboard-jobs-heading">自动化运行</h3><ul>'+rows+'</ul></article>';
 }).join('');
 const update=snapshot?'更新于 '+dashboardTime(snapshot.observedAt)+(stale?' · 数据已过期':''):projectDashboardLoading?'正在读取数据…':'暂无采集数据';
 const hero='<section class="dashboard-hero" aria-label="自动化运行概览"><div class="dashboard-hero-detail"><h2>自动化运行</h2><div class="dashboard-hero-count">'+(verifiedCount?successCount+'<span> / '+verifiedCount+'</span>':'—')+'</div><p>成功任务 / 已核验任务</p><span class="dashboard-hero-state" data-state="'+summaryState+'">'+esc(summaryLabel)+'</span></div><div class="dashboard-hero-ring" style="--dashboard-rate:'+((rate??0)/100)+'turn"><div class="dashboard-ring-track" aria-hidden="true"></div><div class="dashboard-ring-text"><strong>'+(rate===null?'—':rate+'<small>%</small>')+'</strong><span>已核验成功率</span></div></div></section>';
 host.innerHTML='<div class="dashboard-toolbar"><span>'+esc(update)+'</span><button class="btn" data-dashboard-refresh '+(projectDashboardLoading?'disabled':'')+'>刷新</button></div>'+(projectDashboardError?'<p role="alert" class="form-error">'+(snapshot?'读取失败，显示最近一次数据。':'读取失败。')+'请重试。</p>':'')+hero+'<dl class="dashboard-metrics" aria-label="核心数据">'+stats+'</dl><div class="project-dashboard-grid">'+body+'</div>';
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
