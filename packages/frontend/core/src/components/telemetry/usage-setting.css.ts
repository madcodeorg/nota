import { cssVarV2 } from '@toeverything/theme/v2';
import { style } from '@vanilla-extract/css';

export const setting = style({
  color: cssVarV2('text/secondary'),
  fontSize: 13,
  lineHeight: 1.5,
  overflowWrap: 'anywhere',
});

export const field = style({
  border: 0,
  padding: 0,
  margin: 0,
  minWidth: 0,
});

export const control = style({
  justifyContent: 'space-between',
  color: cssVarV2('text/primary'),
  fontSize: 15,
  fontWeight: 500,
  ':focus-within': { outline: '2px solid currentColor', outlineOffset: 2 },
});

export const summary = style({
  width: 'fit-content',
  color: cssVarV2('text/primary'),
  cursor: 'pointer',
  paddingBlock: 4,
  fontWeight: 500,
});

export const features = style({
  marginBlock: 6,
  paddingInlineStart: 20,
  listStyle: 'disc',
});

export const error = style({ color: cssVarV2('status/error') });
