import { style } from '@vanilla-extract/css';

export const emptyWrap = style({
  position: 'relative',
  flex: 1,
  minHeight: 0,
  width: '100%',
});

export const list = style({
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
  width: '100%',
  maxWidth: 860,
  margin: '0 auto',
  padding: '8px 12px 24px',
  color: 'var(--affine-text-primary-color)',
});
export const item = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 56,
  padding: '12px 10px',
  borderRadius: 10,
  color: 'var(--affine-text-primary-color)',
  textDecoration: 'none',
  transition: 'background-color 160ms ease',
  ':visited': { color: 'var(--affine-text-primary-color)' },
  ':hover': { color: 'var(--affine-text-primary-color)' },
  ':active': {
    color: 'var(--affine-text-primary-color)',
    background: 'var(--affine-hover-color)',
  },
  ':focus': { color: 'var(--affine-text-primary-color)' },

  selectors: {
    '&:not(:last-child)': {
      borderBottom: `0.5px solid var(--affine-divider-color)`,
    },
  },
});
export const content = style({
  width: 0,
  flex: 1,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  color: 'var(--affine-text-primary-color)',
  fontSize: 15,
  fontWeight: 650,
});

export const prefixIcon = style({
  width: 24,
  height: 24,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  ':before': {
    content: '""',
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: 'currentColor',
  },
});
export const suffixIcon = style({
  padding: 0,
  fontSize: 24,
  color: 'var(--affine-icon-color)',
});
