import { useService } from '@nota/infra';
import clsx from 'clsx';
import {
  type HTMLAttributes,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
} from 'react';

import { HapticsService } from '../../modules/haptics';
import { SwipeHelper } from '../../utils';
import * as styles from './styles.css';

export interface SwipeMenuProps extends HTMLAttributes<HTMLDivElement> {
  menu: ReactNode;
  /**
   * if the swipe distance is greater than the threshold, will execute the callback
   * @default 200
   */
  executeThreshold?: number;
  onExecute?: () => void;
  normalWidth?: number;
}

const TRANSITION_TRANSFORM =
  'transform 220ms cubic-bezier(0.45, 0.05, 0.55, 0.95)';
const TRANSITION_MENU =
  'transform 220ms cubic-bezier(0.45, 0.05, 0.55, 0.95), width 220ms cubic-bezier(0.45, 0.05, 0.55, 0.95)';

const applyOffset = (
  content: HTMLDivElement,
  menu: HTMLDivElement,
  deltaX: number,
  normalWidth: number,
  animated: boolean
) => {
  const limitedDeltaX = Math.min(0, Math.max(deltaX, -normalWidth * 3));
  content.style.transition = animated ? TRANSITION_TRANSFORM : 'none';
  menu.style.transition = animated ? TRANSITION_MENU : 'none';
  content.style.transform = `translate3d(${limitedDeltaX}px, 0, 0)`;
  menu.style.transform = `translate3d(${limitedDeltaX}px, 0, 0)`;
  menu.style.width = `${Math.max(normalWidth, Math.abs(limitedDeltaX))}px`;
};

let activeMenuCloser: (() => void) | null = null;

/**
 * Only support swipe left yet
 * Only support single menu item yet
 */
export const SwipeMenu = ({
  children,
  className,
  menu,
  normalWidth = 90,
  executeThreshold = 200,
  onExecute,
  ...props
}: SwipeMenuProps) => {
  const haptics = useService(HapticsService);

  const isOpenRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const handleClose = useCallback(() => {
    isOpenRef.current = false;
    if (activeMenuCloser === handleClose) {
      activeMenuCloser = null;
    }
    const content = contentRef.current;
    const menu = menuRef.current;
    if (!content || !menu) return;
    applyOffset(content, menu, 0, normalWidth, true);
  }, [normalWidth]);

  useEffect(() => {
    return () => {
      if (activeMenuCloser === handleClose) {
        activeMenuCloser = null;
      }
    };
  }, [handleClose]);

  useEffect(() => {
    const container = containerRef.current;
    const menu = menuRef.current;
    const content = contentRef.current;
    if (!container || !menu || !content) return;
    const swipeHelper = new SwipeHelper();

    let shouldExecute = false;

    return swipeHelper.init(container, {
      preventScroll: true,
      direction: 'horizontal',
      onSwipeStart() {
        shouldExecute = false;
        if (activeMenuCloser && activeMenuCloser !== handleClose) {
          activeMenuCloser();
        }
      },
      onSwipe({ deltaX: dragX, initialDirection }) {
        if (initialDirection !== 'horizontal') return;

        const deltaX = isOpenRef.current ? dragX - normalWidth : dragX;
        const prevShouldExecute = shouldExecute;
        shouldExecute = deltaX < -executeThreshold;
        if (shouldExecute && !prevShouldExecute) {
          haptics.impact({ style: 'LIGHT' });
        }
        applyOffset(content, menu, deltaX, normalWidth, false);
      },
      onSwipeCancel: handleClose,
      onSwipeEnd({ deltaX: dragX, initialDirection }) {
        if (initialDirection !== 'horizontal') return;

        const deltaX = isOpenRef.current ? dragX - normalWidth : dragX;
        if (shouldExecute) {
          handleClose();
          onExecute?.();
          return;
        }
        // open
        if (deltaX < -normalWidth / 2) {
          applyOffset(content, menu, -normalWidth, normalWidth, true);
          isOpenRef.current = true;
          activeMenuCloser = handleClose;
        }
        // close
        else {
          handleClose();
        }
      },
    });
  }, [executeThreshold, handleClose, haptics, normalWidth, onExecute]);

  return (
    <div
      className={clsx(styles.container, className)}
      ref={containerRef}
      {...props}
    >
      <div className={styles.content} ref={contentRef}>
        {children}
      </div>
      <div className={styles.menu} ref={menuRef} onClick={handleClose}>
        {menu}
      </div>
    </div>
  );
};
