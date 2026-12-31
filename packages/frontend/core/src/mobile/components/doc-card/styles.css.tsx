import {
  bodyEmphasized,
  footnoteRegular,
} from '@toeverything/theme/typography';
import { style } from '@vanilla-extract/css';

export const card = style({
  padding: 12,
  borderRadius: 14,
  border: 'none',
  boxShadow: 'var(--nota-panel-shadow)',
  background: 'var(--affine-background-secondary-color)',

  display: 'flex',
  flexDirection: 'column',
  gap: 6,

  color: 'var(--affine-text-primary-color)',
  ':visited': { color: 'var(--affine-text-primary-color)' },
  ':hover': { color: 'var(--affine-text-primary-color)' },
  ':active': { color: 'var(--affine-text-primary-color)' },
});
export const head = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
});
export const title = style([
  bodyEmphasized,
  {
    width: 0,
    flex: 1,
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    overflow: 'hidden',
    color: 'var(--affine-text-primary-color)',
    fontSize: 14,
    lineHeight: '20px',
    fontWeight: 600,
    letterSpacing: '-0.01em',
  },
]);
export const untitled = style({
  opacity: 0.4,
});
export const content = style([
  footnoteRegular,
  {
    overflow: 'hidden',
    color: 'var(--affine-text-secondary-color)',
    lineHeight: '18px',
  },
]);

export const contentEmpty = style({
  opacity: 0.55,
});
