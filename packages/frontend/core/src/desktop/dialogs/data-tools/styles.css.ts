import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

const line = `1px solid ${cssVarV2('layer/insideBorder/border')}`;
const focus = { outline: '2px solid currentColor', outlineOffset: 2 };

export const panel = style({
  display: 'grid',
  gap: 14,
  width: '100%',
  boxSizing: 'border-box',
  padding: '16px clamp(12px, 3vw, 18px)',
  background: cssVarV2('layer/background/primary'),
  color: cssVarV2('text/primary'),
  border: line,
  borderRadius: 14,
  containerType: 'inline-size',
  fontSize: 14,
});
const control = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  border: 0,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 550,
  borderRadius: 8,
  ':focus-visible': focus,
  ':disabled': { cursor: 'default', opacity: 0.5 },
  '@media': { '(pointer: coarse)': { minHeight: 44 } },
});
export const switcher = style({
  display: 'flex',
  padding: 3,
  gap: 3,
  borderRadius: 10,
  background: cssVarV2('layer/background/tertiary'),
  marginBottom: 6,
});
export const tab = style([
  control,
  {
    flex: 1,
    minHeight: 35,
    background: 'transparent',
    color: cssVarV2('text/secondary'),
    selectors: {
      '&:hover:enabled': { color: cssVarV2('text/primary') },
      '&[aria-pressed=true]': {
        color: cssVarV2('text/primary'),
        background: cssVarV2('layer/background/primary'),
        boxShadow: '0 1px 4px #0002',
      },
      '[data-theme="dark"] &[aria-pressed=true]': {
        background: '#404044',
      },
    },
  },
]);
export const field = style({
  display: 'grid',
  alignItems: 'center',
  position: 'relative',
  gridTemplateColumns: '1fr min(56%, 268px)',
  gap: 10,
  fontWeight: 500,
  '@container': {
    '(max-width: 400px)': { gridTemplateColumns: '1fr 65%', fontSize: 13 },
  },
});
globalStyle(`${field} select`, {
  width: '100%',
  minWidth: 0,
  appearance: 'none',
  textOverflow: 'ellipsis',
  background: cssVarV2('layer/background/tertiary'),
  borderRadius: 9,
  color: 'inherit',
  fontFamily: 'inherit',
  fontWeight: 450,
  fontSize: 13,
  cursor: 'pointer',
  padding: '0 32px 0 12px',
  minHeight: 38,
  border: 0,
  '@media': { '(pointer: coarse)': { minHeight: 44, fontSize: 16 } },
});
globalStyle(`${field} select:focus-visible`, focus);
globalStyle(`${field} > svg`, {
  position: 'absolute',
  right: 12,
  color: cssVarV2('text/secondary'),
  pointerEvents: 'none',
});
export const footer = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  borderTop: line,
  marginTop: 3,
  paddingTop: 15,
  fontSize: 13,
  lineHeight: 1.45,
  overflowWrap: 'anywhere',
  color: cssVarV2('text/secondary'),
  '@container': {
    '(max-width: 400px)': { alignItems: 'stretch', flexDirection: 'column' },
  },
});
export const primary = style([
  control,
  {
    flexShrink: 0,
    minHeight: 38,
    padding: '0 16px',
    background: '#267963',
    color: '#fff',
    ':focus-visible': { outlineColor: '#4eb897' },
    selectors: { '&:enabled:hover': { background: '#206653' } },
  },
]);
export const link = style([
  control,
  {
    background: 'transparent',
    color: cssVarV2('text/primary'),
    justifySelf: 'end',
    padding: '4px 0',
    textDecoration: 'underline',
    textUnderlineOffset: 3,
    flexShrink: 0,
  },
]);
export const error = style({ color: cssVarV2('status/error') });
