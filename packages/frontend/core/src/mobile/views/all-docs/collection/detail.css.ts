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
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    color: 'var(--affine-text-primary-color)',
  },
]);

export const headerIcon = style({
  fontSize: 24,
  color: 'var(--affine-icon-color)',
});
