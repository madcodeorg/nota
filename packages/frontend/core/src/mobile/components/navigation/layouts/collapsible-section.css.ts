import { cssVar } from '@toeverything/theme';
import { headlineRegular } from '@toeverything/theme/typography';
import { style } from '@vanilla-extract/css';

// content
export const content = style({
  paddingTop: 4,
});

// trigger
export const triggerRoot = style({
  fontSize: cssVar('fontXs'),
  height: 24,
  width: '100%',
  userSelect: 'none',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 4px',
  borderRadius: 4,
});
export const triggerLabel = style([
  headlineRegular,
  {
    flexGrow: '0',
    display: 'flex',
    gap: 2,
    alignItems: 'center',
    justifyContent: 'start',
    color: 'var(--affine-text-secondary-color)',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
  },
]);
export const triggerCollapseIcon = style({
  vars: { '--y': '1px', '--r': '90deg' },
  color: 'var(--affine-icon-secondary)',
  transform: 'translateY(var(--y)) rotate(var(--r))',
  transition: 'transform 0.2s',
  selectors: {
    [`${triggerRoot}[data-collapsed="true"] &`]: {
      vars: { '--r': '0deg' },
    },
  },
});
export const triggerActions = style({
  display: 'flex',
  gap: 8,
});
