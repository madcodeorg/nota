import { cssVarV2 } from '@toeverything/theme/v2';
import { style } from '@vanilla-extract/css';

export const accentOptions = style({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: 4,
});

export const accentSwatch = style({
  width: 24,
  height: 24,
  padding: 0,
  border: 0,
  borderRadius: '50%',
  cursor: 'pointer',
  outlineOffset: 2,
  transition: 'transform .12s ease',
  selectors: {
    '&:active': {
      transform: 'scale(0.94)',
    },
    '&[data-selected="true"]': {
      outline: `2px solid ${cssVarV2('text/primary')}`,
    },
    '&:focus-visible': {
      outline: `2px solid ${cssVarV2('text/primary')}`,
    },
  },
});
