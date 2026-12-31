import { style } from '@vanilla-extract/css';

export const sidebar = style({
  width: 268,
  flexShrink: 0,
  height: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--nota-frame-background)',
  borderRight: '1px solid var(--affine-border-color)',
  color: 'var(--affine-text-primary-color)',
  overflow: 'hidden',
});

export const topBar = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  padding: '12px 12px 8px',
});

export const topActions = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
});

export const selectorWrap = style({
  padding: '4px 12px 8px',
});

export const navSection = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
  padding: '4px 8px 8px',
});

export const navItem = style({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  width: '100%',
  padding: '8px 10px',
  borderRadius: 8,
  border: 'none',
  background: 'transparent',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 14,
  fontWeight: 500,
  textAlign: 'left',
  cursor: 'pointer',
  transition: 'background-color 140ms ease, color 140ms ease',
  ':hover': {
    background: 'var(--affine-hover-color)',
    color: 'var(--affine-text-primary-color)',
  },
  selectors: {
    '&[data-active="true"]': {
      background: 'var(--nota-sidebar-active)',
      color: 'var(--affine-text-primary-color)',
      fontWeight: 600,
    },
  },
});

export const navIcon = style({
  fontSize: 18,
  flexShrink: 0,
  color: 'var(--affine-icon-color)',
  selectors: {
    [`${navItem}[data-active="true"] &`]: {
      color: 'var(--nota-accent)',
    },
  },
});

export const treeScroll = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 20,
  padding: '8px 4px 16px',
});

export const footer = style({
  padding: '10px 12px 12px',
  borderTop: '1px solid var(--affine-border-color)',
});

export const newPageBtn = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  width: '100%',
  height: 36,
  borderRadius: 9,
  border: 'none',
  background: 'var(--nota-solid-background)',
  color: 'var(--nota-solid-text)',
  fontSize: 13,
  fontWeight: 600,
  cursor: 'pointer',
  ':hover': {
    background: 'var(--nota-solid-background-hover)',
  },
});
