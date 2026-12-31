import { style } from '@vanilla-extract/css';

export const container = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  width: '100%',
  maxWidth: 820,
  margin: '0 auto',
  padding: '16px',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
});

export const emptyState = style({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  padding: '48px 20px',
  textAlign: 'center',
  color: 'var(--affine-text-secondary-color)',
});

export const emptyTitle = style({
  fontSize: 16,
  fontWeight: 600,
  color: 'var(--affine-text-primary-color)',
});

export const row = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '12px 14px',
  borderRadius: 12,
  background: 'var(--affine-background-secondary-color)',
});

export const rowMain = style({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  minWidth: 0,
  flex: 1,
});

export const rowTitle = style({
  fontSize: 15,
  fontWeight: 500,
  color: 'var(--affine-text-primary-color)',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const rowActions = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flexShrink: 0,
});
