import { SidebarIcon } from '@blocksuite/icons/rc';
import { IconButton, SafeArea } from '@nota/component';
import clsx from 'clsx';
import type {
  HtmlHTMLAttributes,
  ReactElement,
  ReactNode,
  SVGAttributes,
} from 'react';
import { forwardRef } from 'react';

import { useTabletShell } from '../../hooks/use-tablet-layout';
import { NavigationBackButton } from '../navigation-back';
import * as styles from './styles.css';

export interface PageHeaderProps extends Omit<
  HtmlHTMLAttributes<HTMLHeadElement>,
  'prefix'
> {
  /**
   * whether to show back button
   */
  back?: boolean;
  backIcon?: ReactElement<SVGAttributes<SVGElement>>;
  /**
   * Override back button action
   */
  backAction?: () => void;

  /**
   * prefix content, shown after back button(if exists)
   */
  prefix?: ReactNode;

  /**
   * suffix content
   */
  suffix?: ReactNode;

  /**
   * Weather to center the content
   * @default true
   */
  centerContent?: boolean;
  contentClassName?: string;

  prefixClassName?: string;
  prefixStyle?: React.CSSProperties;
  suffixClassName?: string;
  suffixStyle?: React.CSSProperties;

  /**
   * Custom bottom content
   */
  bottom?: ReactNode;
  /**
   * Bottom Spacer height
   */
  bottomSpacer?: number;
  /** Reclaim the navigation row while the editor's keyboard toolbar is visible. */
  collapseWhileTyping?: boolean;
}
export const PageHeader = forwardRef<HTMLDivElement, PageHeaderProps>(
  function PageHeader(
    {
      back,
      backIcon,
      backAction,
      prefix,
      suffix,
      children,
      className,
      centerContent = true,
      contentClassName,
      prefixClassName,
      prefixStyle,
      suffixClassName,
      suffixStyle,
      bottom,
      bottomSpacer,
      collapseWhileTyping,
      ...attrs
    },
    ref
  ) {
    const { isTablet, sidebarOpen, setSidebarOpen } = useTabletShell();
    const typingRow = collapseWhileTyping && styles.collapseWhileTyping;

    return (
      <>
        <SafeArea
          top
          ref={ref}
          className={clsx(
            styles.root,
            isTablet && styles.rootTablet,
            className
          )}
          data-testid="mobile-page-header"
          {...attrs}
        >
          <header className={clsx(styles.inner, typingRow)}>
            <section
              className={clsx(styles.prefix, prefixClassName)}
              style={prefixStyle}
            >
              {isTablet && !sidebarOpen ? (
                <IconButton
                  size={24}
                  icon={<SidebarIcon />}
                  aria-label="Open sidebar"
                  data-testid="tablet-sidebar-expand"
                  onClick={() => setSidebarOpen(true)}
                />
              ) : null}
              {back ? (
                <NavigationBackButton icon={backIcon} backAction={backAction} />
              ) : null}
              {prefix}
            </section>

            <section
              className={clsx(styles.content, contentClassName, {
                center: centerContent,
              })}
            >
              {children}
            </section>

            <section
              className={clsx(styles.suffix, suffixClassName)}
              style={suffixStyle}
            >
              {suffix}
            </section>
          </header>
          {bottom}
        </SafeArea>

        {/* Spacer only needed when header is fixed-positioned on phone */}
        {!isTablet ? (
          <SafeArea top>
            <div className={clsx(styles.headerSpacer, typingRow)} />
            {bottom ? <div style={{ height: bottomSpacer ?? 0 }} /> : null}
          </SafeArea>
        ) : null}
      </>
    );
  }
);
