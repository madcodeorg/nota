import { Avatar } from '@nota/component';
import { useWorkspaceInfo } from '@nota/core/components/hooks/use-workspace-info';
import { WorkspaceAvatar } from '@nota/core/components/workspace-avatar';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { UNTITLED_WORKSPACE_NAME } from '@nota/env/constant';
import { useServiceOptional } from '@nota/infra';
import { CaretDownIcon } from '@phosphor-icons/react';
import clsx from 'clsx';
import { forwardRef, type HTMLAttributes } from 'react';

import { card, compactCard, dropdownIcon, label, labelText } from './card.css';

export interface CurrentWorkspaceCardProps extends HTMLAttributes<HTMLButtonElement> {
  compact?: boolean;
}

export const CurrentWorkspaceCard = forwardRef<
  HTMLButtonElement,
  CurrentWorkspaceCardProps
>(function CurrentWorkspaceCard(
  { onClick, className, compact = false, ...attrs },
  ref
) {
  const currentWorkspace = useServiceOptional(WorkspaceService)?.workspace;
  const info = useWorkspaceInfo(currentWorkspace?.meta);
  const name = info?.name ?? UNTITLED_WORKSPACE_NAME;
  return (
    <button
      type="button"
      ref={ref}
      onClick={onClick}
      className={clsx(compact ? compactCard : card, className)}
      {...attrs}
    >
      {compact ? null : currentWorkspace ? (
        <WorkspaceAvatar
          key={currentWorkspace?.id}
          meta={currentWorkspace?.meta}
          rounded={6}
          data-testid="workspace-avatar"
          size={34}
          name={name}
          colorfulFallback
        />
      ) : (
        <Avatar size={34} rounded={6} colorfulFallback />
      )}
      <span className={label}>
        <span className={labelText}>{name}</span>
        <CaretDownIcon className={dropdownIcon} aria-hidden />
      </span>
    </button>
  );
});
