import { MoreHorizontalIcon, SidebarIcon } from '@blocksuite/icons/rc';
import { IconButton, MobileMenu, SafeArea } from '@nota/component';
import { WorkbenchLink } from '@nota/core/modules/workbench';
import { TrashIcon } from '@phosphor-icons/react';

import { useTabletShell } from '../../hooks/use-tablet-layout';
import { header, headerContent, headerLeft, trash } from './style.css';
import { AllDocsTabs } from './tabs';

export interface AllDocsHeaderProps {
  operations?: React.ReactNode;
}

export const AllDocsHeader = ({ operations }: AllDocsHeaderProps) => {
  const { isTablet, sidebarOpen, setSidebarOpen } = useTabletShell();

  return (
    <SafeArea top className={header}>
      <header className={headerContent}>
        <div className={headerLeft}>
          {isTablet && !sidebarOpen ? (
            <IconButton
              size={24}
              icon={<SidebarIcon />}
              aria-label="Open sidebar"
              data-testid="tablet-sidebar-expand"
              onClick={() => setSidebarOpen(true)}
            />
          ) : null}
          <AllDocsTabs />
        </div>
        {operations ? (
          <MobileMenu items={operations}>
            <IconButton icon={<MoreHorizontalIcon />} />
          </MobileMenu>
        ) : null}
        {!isTablet || !sidebarOpen ? (
          <WorkbenchLink
            to="/trash"
            aria-label="Trash"
            data-testid="home-library-trash"
            className={trash}
            draggable={false}
          >
            <TrashIcon size={21} aria-hidden />
          </WorkbenchLink>
        ) : null}
      </header>
    </SafeArea>
  );
};
