import { HomeRecent, useRecentNotes } from '@nota/core/components/home-recent';
import { AddPageButton } from '@nota/core/modules/app-sidebar/views/add-page-button';
import { ViewIcon, ViewTitle } from '@nota/core/modules/workbench';
import { PlusIcon } from '@phosphor-icons/react';

import { HomeLibrary } from './home-library';
import * as styles from './styles.css';

export function Component() {
  const recent = useRecentNotes();
  return (
    <>
      <ViewTitle title="Home" />
      <ViewIcon icon="home" />
      <div className={styles.scroll} data-testid="desktop-home">
        <div className={styles.body}>
          <div className={styles.titleBar}>
            <h1 className={styles.title}>Home</h1>
            <AddPageButton className={styles.create}>
              <PlusIcon size={18} weight="bold" aria-hidden />
              New note
            </AddPageButton>
          </div>
          <HomeRecent notes={recent} />
          <HomeLibrary />
        </div>
      </div>
    </>
  );
}
