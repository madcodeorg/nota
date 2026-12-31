import { createVar, style } from '@vanilla-extract/css';

import { globalVars } from '../../styles/variables.css';

export const appTabsBackground = createVar('appTabsBackground');

export const appTabs = style({
  vars: {
    [appTabsBackground]: 'var(--affine-background-primary-color)',
  },
  backgroundColor: appTabsBackground,
  borderTop: '1px solid var(--affine-border-color)',
  contain: 'layout style',
  width: '100%',
  flexShrink: 0,
  zIndex: 5,
  marginBottom: -2,
  selectors: {
    '&[data-with-actions]': {
      display: 'flex',
      alignItems: 'center',
      paddingLeft: 'max(4px, env(safe-area-inset-left))',
      paddingRight: 'max(4px, env(safe-area-inset-right))',
    },
    '&[data-fixed="true"]': {
      position: 'fixed',
      bottom: -2,
      marginBottom: 0,
    },
  },
});
export const appTabsInner = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  height: `calc(${globalVars.appTabHeight} + 2px)`,
  paddingLeft: 'max(8px, env(safe-area-inset-left))',
  paddingRight: 'max(8px, env(safe-area-inset-right))',
  selectors: {
    [`${appTabs}[data-with-actions] &`]: {
      flex: 1,
      minWidth: 0,
      padding: 0,
      overflowX: 'auto',
      scrollbarWidth: 'none',
    },
  },
});
export const tabItem = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 0,
  flex: 1,
  height: '100%',
  padding: 0,
  background: 'none',
  border: 0,
  borderRadius: 10,
  fontFamily: 'inherit',
  fontSize: 23,
  color: 'var(--affine-text-secondary-color)',
  lineHeight: 1,
  cursor: 'pointer',
  textDecoration: 'none',
  transition: 'color 160ms ease',
  ':focus-visible': {
    outline: '2px solid var(--nota-accent)',
    outlineOffset: -2,
  },
  selectors: {
    [`${appTabs}[data-with-actions] &`]: {
      minWidth: 44,
    },
    '&[data-active="true"]': {
      color:
        'color-mix(in srgb, var(--nota-accent) 80%, var(--affine-text-primary-color))',
    },
  },
});

export const icon = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
});

export const label = style({
  fontSize: 11,
  lineHeight: '13px',
  fontWeight: 550,
  letterSpacing: '-0.015em',
  whiteSpace: 'nowrap',
  selectors: {
    [`${appTabs}[data-with-actions] &`]: { display: 'none' },
  },
});

export const create = style([
  icon,
  {
    width: 48,
    height: 48,
    borderRadius: '50%',
    color: '#fff',
    backgroundColor: 'var(--nota-accent)',
    boxShadow:
      '0 2px 6px color-mix(in srgb, var(--nota-accent) 20%, transparent)',
    selectors: {
      [`${appTabs}[data-with-actions] &`]: { width: 38, height: 38 },
    },
  },
]);
