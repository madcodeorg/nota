import { ArrowLeftSmallIcon, CloseIcon } from '@blocksuite/icons/rc';
import {
  IconButton,
  type IconButtonProps,
  useIsInsideModal,
} from '@nota/component';
import { useI18n } from '@nota/i18n';
import { useService } from '@nota/infra';
import { useCallback, useEffect, useMemo } from 'react';

import { NavigationGestureService } from '../../modules/navigation-gesture';

export interface NavigationBackButtonProps extends IconButtonProps {
  backAction?: () => void;
}

/**
 * A button to control the back behavior of the mobile app, as well as manage navigation gesture
 */
export const NavigationBackButton = ({
  icon,
  backAction,
  children,
  style: propsStyle,
  ...otherProps
}: NavigationBackButtonProps) => {
  const navigationGesture = useService(NavigationGestureService);
  const isInsideModal = useIsInsideModal();
  const t = useI18n();

  const handleRouteBack = useCallback(() => {
    backAction ? backAction() : history.back();
  }, [backAction]);

  useEffect(() => {
    if (isInsideModal) return;

    const prev = navigationGesture.enabled$.value;
    navigationGesture.setEnabled(true);

    return () => {
      navigationGesture.setEnabled(prev);
    };
  }, [isInsideModal, navigationGesture]);

  const style = useMemo(() => ({ padding: 10, ...propsStyle }), [propsStyle]);

  if (children) return children;

  return (
    <IconButton
      size={24}
      style={style}
      onClick={handleRouteBack}
      icon={icon ?? (isInsideModal ? <CloseIcon /> : <ArrowLeftSmallIcon />)}
      aria-label={
        isInsideModal
          ? t['com.affine.peek-view-controls.close']()
          : t['com.affine.backButton']()
      }
      data-testid="page-header-back"
      {...otherProps}
    />
  );
};
