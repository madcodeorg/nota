import { bodyRegular } from '@toeverything/theme/typography';
import { generateIdentifier, style } from '@vanilla-extract/css';

export const searchVTName = generateIdentifier('mobile-search-input');
export const searchVTScope = generateIdentifier('mobile-search');

export const wrapper = style({
  position: 'relative',
  height: 40,
  borderRadius: 11,
  border: '1px solid transparent',
  backgroundColor: 'var(--affine-background-secondary-color)',
  overflow: 'hidden',
  transition: 'border-color 140ms ease',

  selectors: {
    '&:focus-within': {
      borderColor: 'var(--affine-border-color)',
    },
    [`[data-${searchVTScope}] &`]: {
      viewTransitionName: searchVTName,
    },
  },
});

export const prefixIcon = style({
  position: 'absolute',
  width: 36,
  height: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: 'var(--affine-icon-color)',
  pointerEvents: 'none',
});

export const input = style([
  bodyRegular,
  {
    padding: '10px 8px 10px 36px',
    width: '100%',
    height: '100%',
    outline: 'none',
    border: 'none',
    background: 'transparent',
    color: 'var(--affine-text-primary-color)',
  },
]);

export const placeholder = style([
  input,
  {
    position: 'absolute',
    left: 0,
    top: 0,
    pointerEvents: 'none',
    color: 'var(--affine-placeholder-color)',
  },
]);
