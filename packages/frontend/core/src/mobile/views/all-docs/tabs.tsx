import { WorkbenchLink, WorkbenchService } from '@nota/core/modules/workbench';
import { useLiveData, useService } from '@nota/infra';

import * as styles from './style.css';

interface Tab {
  to: string;
  label: string;
}

const tabs: Tab[] = [
  {
    to: '/all',
    label: 'All notes',
  },
  {
    to: '/collection',
    label: 'Collections',
  },
  {
    to: '/tag',
    label: 'Tags',
  },
];

export const AllDocsTabs = () => {
  const workbench = useService(WorkbenchService).workbench;
  const location = useLiveData(workbench.location$);

  return (
    <nav aria-label="Library" className={styles.tabs}>
      {tabs.map(tab => {
        return (
          <WorkbenchLink
            data-active={location.pathname === tab.to}
            aria-current={location.pathname === tab.to ? 'page' : undefined}
            replaceHistory
            className={styles.tab}
            key={tab.to}
            to={tab.to}
          >
            {tab.label}
          </WorkbenchLink>
        );
      })}
    </nav>
  );
};
