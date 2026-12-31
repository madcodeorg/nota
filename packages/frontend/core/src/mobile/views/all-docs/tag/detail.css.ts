import { bodyEmphasized } from '@toeverything/theme/typography';
import { style } from '@vanilla-extract/css';

export const header = style({
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
  borderBottom: '1px solid var(--affine-border-color)',
});
export const headerContent = style([
  bodyEmphasized,
  {
    color: 'var(--affine-text-primary-color)',
    whiteSpace: 'nowrap',
    textOverflow: 'ellipsis',
    overflow: 'hidden',
  },
]);

export const headerIcon = style({
  width: 24,
  height: 24,
  marginRight: 8,
  color: 'var(--affine-icon-color)',
  display: 'inline-flex',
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
