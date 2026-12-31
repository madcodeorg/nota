import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

export const root = style({
  fontSize: 13,
  height: 30,
  width: '100%',
  userSelect: 'none',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingRight: 6,
  borderRadius: 6,
});

export const actions = style({
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  color: cssVarV2('icon/secondary'),
});

globalStyle(root + ':not(:hover):not(:focus-within) [data-secondary="true"]', {
  opacity: 0,
});

export const label = style({
  color: cssVarV2('text/secondary'),
  flex: 1,
  height: '100%',
  padding: '0 6px',
  background: 'transparent',
  border: 0,
  font: 'inherit',
  fontWeight: 550,
  lineHeight: '20px',
  display: 'flex',
  gap: 6,
  borderRadius: 6,
  alignItems: 'center',
  cursor: 'pointer',
  ':hover': { color: cssVarV2('text/primary') },
});

export const icon = style({
  display: 'flex',
  fontSize: 14,
  color: cssVarV2('icon/secondary'),
});

export const collapseIcon = style({
  color: cssVarV2('icon/secondary'),
  transform: 'rotate(90deg)',
  transition: 'transform 0.16s ease',
  selectors: {
    [root + '[data-collapsed="true"] &']: {
      transform: 'rotate(0deg)',
    },
  },
});
