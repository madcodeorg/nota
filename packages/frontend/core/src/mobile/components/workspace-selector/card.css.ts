import { bodyEmphasized } from '@toeverything/theme/typography';
import { style } from '@vanilla-extract/css';

export const card = style({
  display: 'flex',
  width: '100%',
  alignItems: 'center',
  gap: 10,
  minHeight: 48,
  padding: '6px 10px',
  borderRadius: 12,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  boxShadow: 'var(--nota-panel-shadow)',
  cursor: 'pointer',
});

export const compactCard = style({
  display: 'inline-flex',
  alignItems: 'center',
  minHeight: 44,
  maxWidth: '100%',
  padding: '0 4px',
  borderRadius: 10,
  border: '1px solid transparent',
  background: 'transparent',
  cursor: 'pointer',
  transition: 'background-color 150ms ease',
  ':active': {
    background: 'var(--affine-hover-color)',
  },
  ':focus-visible': {
    outline: '2px solid var(--nota-accent)',
  },
});

export const label = style([
  bodyEmphasized,
  {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
    color: 'var(--affine-text-primary-color)',
    fontSize: 15,
    lineHeight: '20px',
    fontWeight: 650,
    letterSpacing: '-0.01em',
    selectors: {
      [`${compactCard} &`]: {
        fontSize: 14,
        fontWeight: 550,
        letterSpacing: '-0.02em',
      },
    },
  },
]);

export const labelText = style({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const dropdownIcon = style({
  fontSize: 16,
  flexShrink: 0,
  color: 'var(--affine-icon-secondary)',
});
