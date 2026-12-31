import { IconButton } from '@nota/component';
import { useLiveData, useService } from '@nota/infra';
import { track } from '@nota/track';
import { useCallback } from 'react';
import { LuPanelLeftClose, LuPanelLeftOpen } from 'react-icons/lu';

import { AppSidebarService } from '../../services/app-sidebar';
import * as styles from './sidebar-switch.css';

export const SidebarSwitch = ({
  show,
  className,
}: {
  show: boolean;
  className?: string;
}) => {
  const appSidebarService = useService(AppSidebarService).sidebar;
  const open = useLiveData(appSidebarService.open$);
  const Icon = open ? LuPanelLeftClose : LuPanelLeftOpen;
  const label = open ? 'Collapse sidebar' : 'Expand sidebar';
  const handleClickSwitch = useCallback(() => {
    track.$.navigationPanel.$.toggle({
      type: open ? 'collapse' : 'expand',
    });
    appSidebarService.setHovering(false);
    appSidebarService.toggleSidebar();
  }, [appSidebarService, open]);

  return (
    <div
      data-show={show}
      className={styles.sidebarSwitchClip}
      data-testid={`app-sidebar-arrow-button-${open ? 'collapse' : 'expand'}`}
    >
      <IconButton
        aria-label={label}
        title={label}
        className={className}
        size="24"
        style={{
          zIndex: 1,
        }}
        onClick={handleClickSwitch}
      >
        <Icon size={19} aria-hidden />
      </IconButton>
    </div>
  );
};
