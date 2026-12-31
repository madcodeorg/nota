import { style } from '@vanilla-extract/css';

export const root = style({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
});

export const inner = style({
  flex: 1,
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  maxWidth: 820,
  margin: '0 auto',
  padding: '12px 16px',
  gap: 12,
});

export const topBarActions = style({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
});

export const setupBanner = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  padding: '12px 14px',
  borderRadius: 14,
  background: 'var(--affine-background-secondary-color)',
  fontSize: 13,
  lineHeight: '18px',
});

export const setupText = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
});

export const sessionBar = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  overflowX: 'auto',
  paddingBottom: 2,
});

export const sessionPill = style({
  padding: '5px 10px',
  borderRadius: 999,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 12,
  whiteSpace: 'nowrap',
  cursor: 'pointer',
  selectors: {
    '&[data-active="true"]': {
      borderColor: 'var(--nota-accent)',
      color: 'var(--affine-text-primary-color)',
      fontWeight: 600,
    },
  },
});

export const messages = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: '4px 0',
});

export const emptyState = style({
  margin: 'auto 0',
  textAlign: 'center',
  padding: '32px 16px',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 8,
  color: 'var(--affine-text-secondary-color)',
});

export const emptyTitle = style({
  fontSize: 17,
  fontWeight: 600,
  color: 'var(--affine-text-primary-color)',
});

export const messageCard = style({
  padding: '12px 14px',
  borderRadius: 14,
  background: 'var(--affine-background-secondary-color)',
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  selectors: {
    '&[data-role="user"]': {
      alignSelf: 'flex-end',
      maxWidth: '85%',
      background: 'var(--nota-solid-background)',
      color: 'var(--nota-solid-text)',
    },
    '&[data-role="assistant"]': {
      alignSelf: 'stretch',
    },
  },
});

export const messageBody = style({
  whiteSpace: 'pre-wrap',
  wordBreak: 'break-word',
  fontSize: 14,
  lineHeight: '21px',
});

export const citationRow = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
});

export const citationChip = style({
  padding: '3px 9px',
  borderRadius: 999,
  border: 'none',
  background: 'var(--affine-hover-color)',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 12,
  cursor: 'pointer',
});

export const actionRow = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 6,
  paddingTop: 4,
});

export const composer = style({
  display: 'flex',
  alignItems: 'flex-end',
  gap: 8,
  padding: '8px 10px 8px 14px',
  borderRadius: 16,
  background: 'var(--affine-background-secondary-color)',
  border: '1px solid transparent',
  transition: 'border-color 140ms ease',
  selectors: {
    '&:focus-within': {
      borderColor: 'var(--affine-border-color)',
    },
  },
});

export const textarea = style({
  flex: 1,
  minWidth: 0,
  minHeight: 38,
  maxHeight: 140,
  resize: 'none',
  border: 'none',
  outline: 'none',
  background: 'transparent',
  color: 'var(--affine-text-primary-color)',
  fontSize: 14,
  lineHeight: '20px',
  padding: '6px 0',
});
