import { style } from '@vanilla-extract/css';

export const root = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
});

export const inner = style({
  width: '100%',
  maxWidth: 820,
  margin: '0 auto',
  padding: '16px',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
});

export const notice = style({
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 12,
  lineHeight: '17px',
});

export const recorderCard = style({
  padding: '16px',
  borderRadius: 14,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
});

export const timerRow = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
});

export const timerText = style({
  fontFamily: 'var(--affine-font-number-family)',
  fontSize: 28,
  fontWeight: 700,
  color: 'var(--affine-text-primary-color)',
});

export const statusBadge = style({
  fontSize: 12,
  fontWeight: 600,
  padding: '4px 10px',
  borderRadius: 999,
  background: 'color-mix(in srgb, var(--nota-accent) 14%, transparent)',
  color: 'var(--nota-accent)',
});

export const controls = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
});

export const fieldLabel = style({
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--affine-text-secondary-color)',
});

export const input = style({
  width: '100%',
  padding: '9px 12px',
  borderRadius: 10,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  color: 'var(--affine-text-primary-color)',
  fontSize: 14,
  outline: 'none',
});

export const textarea = style({
  width: '100%',
  minHeight: 104,
  padding: '10px 12px',
  borderRadius: 10,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  color: 'var(--affine-text-primary-color)',
  fontSize: 14,
  lineHeight: '20px',
  resize: 'vertical',
  outline: 'none',
});

export const saveBar = style({
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  paddingBottom: 16,
});
