import {
  getDateFromUrl,
  JournalPlaceholder,
} from '@nota/core/desktop/pages/workspace/journals';
import { JournalService } from '@nota/core/modules/journal';
import { ViewService, WorkbenchService } from '@nota/core/modules/workbench';
import { i18nTime } from '@nota/i18n';
import { useLiveData, useService } from '@nota/infra';
import dayjs from 'dayjs';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';

import { Page, PageHeader } from '../../components';
import { JournalDatePicker } from './detail/journal-date-picker';
import * as styles from './journals.css';

export const JournalsPageWithConfirmation = () => {
  const journalService = useService(JournalService);
  const workbench = useService(WorkbenchService).workbench;
  const view = useService(ViewService).view;
  const location = useLiveData(view.location$);
  const dateString = getDateFromUrl(location);
  const [ready, setReady] = useState(false);
  const allJournalDates = useLiveData(journalService.allJournalDates$);

  const handleDateChange = useCallback(
    (date: string) => {
      workbench.open(`/journals?date=${date}`, { at: 'active' });
    },
    [workbench]
  );

  useLayoutEffect(() => {
    // only handle current route
    if (!location.pathname.startsWith('/journals')) return;

    // check if the journal is created
    const docs = journalService.journalsByDate$(dateString).value;
    if (docs.length === 0) {
      setReady(true);
      return;
    }

    // if created, redirect to the journal
    const journal = docs[0];
    workbench.openDoc(journal.id, { replaceHistory: true, at: 'active' });
  }, [dateString, journalService, location.pathname, view, workbench]);

  const header = useMemo(
    () => (
      <PageHeader
        className={styles.header}
        bottom={
          <JournalDatePicker
            date={dateString}
            onChange={handleDateChange}
            withDotDates={allJournalDates}
            className={styles.journalDatePicker}
          />
        }
        contentClassName={styles.headerTitle}
        bottomSpacer={94}
      >
        {i18nTime(dayjs(dateString), { absolute: { accuracy: 'month' } })}
      </PageHeader>
    ),
    [allJournalDates, dateString, handleDateChange]
  );

  if (!ready) return null;

  return (
    <Page header={header} tab>
      <div className={styles.container}>
        <JournalPlaceholder dateString={dateString} />
      </div>
    </Page>
  );
};

export const Component = () => {
  return <JournalsPageWithConfirmation />;
};
