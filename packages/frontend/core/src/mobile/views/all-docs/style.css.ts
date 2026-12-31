import { globalStyle, style } from '@vanilla-extract/css';

const basicHeader = style({
  width: '100%',
  height: 44,
});
export const header = style({
  width: '100%',
  position: 'sticky',
  top: 0,
  background: 'var(--affine-background-primary-color)',
  borderBottom: '1px solid var(--affine-border-color)',
  zIndex: 10,
});
export const headerSpace = style([basicHeader]);
export const headerContent = style([
  basicHeader,
  {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    padding: '0 8px 0 16px',
  },
]);
export const headerLeft = style({
  display: 'flex',
  alignItems: 'center',
  flex: 1,
  gap: 8,
  minWidth: 0,
});

export const tabs = style({
  height: 44,
  gap: 16,
  display: 'flex',
  overflowX: 'auto',
  scrollbarWidth: 'none',
  alignItems: 'center',
});
export const tab = style({
  display: 'inline-flex',
  alignItems: 'center',
  flexShrink: 0,
  minHeight: 44,
  fontSize: 16,
  whiteSpace: 'nowrap',
  fontWeight: 600,
  lineHeight: '28px',
  color: 'var(--affine-text-secondary-color)',
  letterSpacing: 0,
  selectors: {
    '&[data-active="true"]': {
      color: 'var(--affine-text-primary-color)',
    },
  },
});

export const trash = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 44,
  height: 44,
  flexShrink: 0,
  color: 'var(--affine-text-secondary-color)',
  borderRadius: 10,
  ':active': { background: 'var(--affine-hover-color)' },
});

export const explorer = style({
  flex: 1,
  minHeight: 0,
  background: 'transparent',
});

globalStyle(`${explorer} [data-testid="doc-list-item"]`, {
  color: 'var(--affine-text-primary-color)',
});
