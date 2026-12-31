import { bodyEmphasized } from '@toeverything/theme/typography';
import { cssVarV2 } from '@toeverything/theme/v2';
import { style } from '@vanilla-extract/css';

export const modalContent = style({
  minHeight: 0,
  padding: '12px 0',
  borderRadius: 22,
  '@media': {
    '(min-width: 768px)': {
      maxWidth: 460,
      borderRadius: 18,
    },
  },
});

export const header = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 8,
  padding: '10px 16px',
});
export const title = style([
  bodyEmphasized,
  {
    color: cssVarV2('text/primary'),
  },
]);
