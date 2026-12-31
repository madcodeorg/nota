import clsx from 'clsx';
import {
  type ForwardedRef,
  forwardRef,
  type PropsWithChildren,
  type ReactNode,
} from 'react';
import { LuChevronRight } from 'react-icons/lu';

import * as styles from './index.css';

export type CategoryDividerProps = PropsWithChildren<
  {
    label: string;
    icon?: ReactNode;
    className?: string;
    collapsed?: boolean;
    setCollapsed?: (collapsed: boolean) => void;
  } & {
    [key: `data-${string}`]: unknown;
  }
>;

export const CategoryDivider = forwardRef(
  (
    {
      label,
      icon,
      children,
      className,
      collapsed,
      setCollapsed,
      ...otherProps
    }: CategoryDividerProps,
    ref: ForwardedRef<HTMLDivElement>
  ) => {
    const collapsible = collapsed !== undefined;

    return (
      <div
        className={clsx(styles.root, className)}
        ref={ref}
        data-collapsed={collapsed}
        data-collapsible={collapsible}
        {...otherProps}
      >
        <button
          type="button"
          className={styles.label}
          disabled={!collapsible}
          aria-expanded={collapsible ? !collapsed : undefined}
          onClick={() => setCollapsed?.(!collapsed)}
        >
          {collapsible && (
            <LuChevronRight
              size={14}
              aria-hidden
              data-testid="category-divider-collapse-button"
              className={styles.collapseIcon}
            />
          )}
          {icon && <span className={styles.icon}>{icon}</span>}
          <span>{label}</span>
        </button>
        {children && <div className={styles.actions}>{children}</div>}
      </div>
    );
  }
);

CategoryDivider.displayName = 'CategoryDivider';
