import { style } from '@vanilla-extract/css';

export const wordmark = style({
  display: 'block',
  minWidth: 48,
  height: 'auto',
  aspectRatio: '638 / 285',
  marginTop: 4,
  selectors: {
    '[data-theme="dark"] &': {
      filter: 'invert(1)',
    },
  },
});
