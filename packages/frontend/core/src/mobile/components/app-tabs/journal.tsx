import { DocDisplayMetaService } from '@nota/core/modules/doc-display-meta';
import { JournalService } from '@nota/core/modules/journal';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { useLiveData, useService } from '@nota/infra';
import { CalendarDotsIcon } from '@phosphor-icons/react';
import { useCallback, useMemo } from 'react';

import { TabItem } from './tab-item';
import type { AppTabCustomFCProps } from './type';

export const AppTabJournal = ({ tab }: AppTabCustomFCProps) => {
  const workbench = useService(WorkbenchService).workbench;
  const location = useLiveData(workbench.location$);
  const journalService = useService(JournalService);
  const docDisplayMetaService = useService(DocDisplayMetaService);

  const maybeDocId = location.pathname.split('/')[1];
  const journalDate = useLiveData(
    useMemo(
      () => (maybeDocId ? journalService.journalDate$(maybeDocId) : null),
      [journalService, maybeDocId]
    )
  );
  const JournalIcon = useLiveData(
    useMemo(
      () =>
        journalDate && maybeDocId
          ? docDisplayMetaService.icon$(maybeDocId)
          : null,
      [docDisplayMetaService, journalDate, maybeDocId]
    )
  );

  const handleOpenToday = useCallback(() => {
    workbench.open('/journals', { at: 'active' });
  }, [workbench]);

  const Icon = journalDate && JournalIcon ? JournalIcon : CalendarDotsIcon;

  return (
    <TabItem onClick={handleOpenToday} id={tab.key} label="Journal">
      <Icon />
    </TabItem>
  );
};
