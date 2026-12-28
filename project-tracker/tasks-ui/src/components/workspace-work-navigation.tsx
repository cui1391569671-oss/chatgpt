import { Calculator, FileSpreadsheet, FolderOpen, LayoutDashboard, Truck } from 'lucide-react';
import { workspacePageMeta, workspaceSiteNavigation } from '../workspace-page-meta.mjs';

const routeIcons = {
  home: LayoutDashboard,
  drive: FileSpreadsheet,
  projectBudget: Calculator,
  projectShipping: Truck,
};

const shortLabels = {
  home: '概览',
  drive: '基础信息',
  projectBudget: '预算',
  projectShipping: '发货',
};

/** One navigation surface, styled as a floating sidebar or a mobile tab bar. */
export function WorkspaceWorkNavigation({ bridge, snapshot, accountMenu }) {
  const entries = [['work', 'home'], ...workspaceSiteNavigation('work').flatMap(group => group.items)];

  return <div className="wb-work-rail">
    <a className="wb-work-brand" href="/work" aria-label="工作台首页" onClick={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      bridge.navigate('home');
    }}>
      <img src="/favicon.svg?v=workbench-daylight-1" width={32} height={32} alt="" />
      <span>工作台</span>
    </a>
    <nav className="wb-work-links" aria-label="主导航">
      {entries.map(([space, id]) => {
        const Icon = routeIcons[id] || FolderOpen;
        const label = workspacePageMeta(space, id).label;
        return <a key={id} href={'/' + space + '?view=' + id} aria-label={label} title={label}
          aria-current={snapshot.view === id ? 'page' : undefined} className="wb-work-link"
          onClick={event => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            bridge.navigate(id);
          }}>
          <Icon size={19} aria-hidden="true" />
          <span className="wb-work-link-label">{label}</span>
          <span className="wb-work-link-short" aria-hidden="true">{shortLabels[id] || label}</span>
        </a>;
      })}
    </nav>
    <div className="wb-work-account">{accountMenu}</div>
  </div>;
}
