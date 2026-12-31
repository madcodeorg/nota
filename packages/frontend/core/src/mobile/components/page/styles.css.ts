import { style } from '@vanilla-extract/css';

export const page = style({
  width: '100%',
  height: '100dvh',
  overflow: 'hidden',
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
});
