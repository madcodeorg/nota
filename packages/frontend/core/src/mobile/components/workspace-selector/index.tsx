import { MobileMenu } from '@nota/component';
import { WorkspacesService } from '@nota/core/modules/workspace';
import { useServiceOptional } from '@nota/infra';
import { track } from '@nota/track';
import {
  forwardRef,
  type HTMLAttributes,
  useCallback,
  useEffect,
  useState,
} from 'react';

import { CurrentWorkspaceCard } from './current-card';
import { SelectorMenu } from './menu';

export interface WorkspaceSelectorProps extends HTMLAttributes<HTMLButtonElement> {
  compact?: boolean;
}

export const WorkspaceSelector = forwardRef<
  HTMLButtonElement,
  WorkspaceSelectorProps
>(function WorkspaceSelector({ className, compact = false }, ref) {
  const [open, setOpen] = useState(false);
  const workspaceManager = useServiceOptional(WorkspacesService);

  const openMenu = useCallback(() => {
    track.$.navigationPanel.workspaceList.open();
    setOpen(true);
  }, []);
  const close = useCallback(() => {
    setOpen(false);
  }, []);

  // revalidate workspace list when open workspace list
  useEffect(() => {
    if (open) workspaceManager?.list.revalidate();
  }, [workspaceManager, open]);

  return (
    <MobileMenu
      items={<SelectorMenu onClose={close} />}
      rootOptions={{ open }}
      contentOptions={{
        onInteractOutside: close,
        onEscapeKeyDown: close,
        style: { padding: 0 },
      }}
    >
      <CurrentWorkspaceCard
        ref={ref}
        compact={compact}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openMenu}
        className={className}
      />
    </MobileMenu>
  );
});
