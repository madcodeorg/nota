import { cssVarV2 } from '@toeverything/theme/v2';
import { style } from '@vanilla-extract/css';

const primary = cssVarV2('text/primary');
const secondary = cssVarV2('text/secondary');
const accent = 'var(--nota-accent)';
const focus = { outline: `2px solid ${accent}`, outlineOffset: 2 };

export const recent = style({
  margin: '28px 0 0',
  width: '100%',
  color: primary,
  selectors: {
    '&[data-mobile="true"]': {
      boxSizing: 'border-box',
      maxWidth: 860,
      margin: '18px auto 0',
      padding: '0 20px',
    },
  },
});
const mobile = `${recent}[data-mobile="true"] &`;

export const header = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  marginBottom: 4,
  selectors: { [mobile]: { marginBottom: 0 } },
});
export const heading = style({
  fontFamily: 'inherit',
  fontSize: 20,
  lineHeight: 1.3,
  fontWeight: 675,
  letterSpacing: '-0.035em',
  margin: 0,
  selectors: { [mobile]: { fontSize: 19 } },
});
const button = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  flexShrink: 0,
  color: 'inherit',
  cursor: 'pointer',
  font: 'inherit',
  background: 'none',
  padding: 0,
  border: 0,
  borderRadius: 8,
  ':focus-visible': focus,
});
export const all = style([
  button,
  {
    gap: 3,
    fontWeight: 550,
    color: accent,
    minHeight: 40,
    fontSize: 14,
    ':hover': { textDecoration: 'underline' },
    selectors: { [mobile]: { fontSize: 13 } },
  },
]);
export const list = style({ listStyle: 'none', margin: 0, padding: 0 });
export const row = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  selectors: {
    '& + &': {
      borderTop: `1px solid ${cssVarV2('layer/insideBorder/border')}`,
    },
    [mobile]: { gap: 2 },
  },
});
export const link = style({
  display: 'flex',
  alignItems: 'center',
  flex: 1,
  minWidth: 0,
  minHeight: 76,
  gap: 18,
  color: 'inherit',
  textDecoration: 'none',
  borderRadius: 8,
  paddingBlock: 10,
  ':focus-visible': focus,
  selectors: { [mobile]: { gap: 12, minHeight: 66 } },
});
export const thumbnail = style({
  width: 72,
  height: 52,
  borderRadius: 10,
  display: 'grid',
  placeItems: 'center',
  color: secondary,
  position: 'relative',
  flexShrink: 0,
  overflow: 'hidden',
  background: cssVarV2('layer/background/hoverOverlay'),
  selectors: { [mobile]: { width: 49, height: 43, borderRadius: 9 } },
});
export const picture = style({
  position: 'absolute',
  inset: 0,
  height: '100%',
  width: '100%',
  objectFit: 'cover',
});
export const copy = style({ minWidth: 0, flex: 1 });
export const title = style({
  display: '-webkit-box',
  WebkitBoxOrient: 'vertical',
  WebkitLineClamp: 2,
  overflow: 'hidden',
  overflowWrap: 'anywhere',
  fontWeight: 620,
  fontSize: 16,
  lineHeight: 1.35,
  letterSpacing: '-0.022em',
  selectors: {
    [mobile]: { fontSize: 15 },
    [`${link}:hover &`]: { color: accent },
  },
});
export const preview = style({
  display: 'block',
  color: secondary,
  fontSize: 14,
  lineHeight: 1.4,
  marginTop: 3,
  letterSpacing: '-0.01em',
  overflow: 'hidden',
  whiteSpace: 'nowrap',
  textOverflow: 'ellipsis',
  selectors: { [mobile]: { fontSize: 12.5 } },
});
export const favorite = style([
  button,
  {
    width: 44,
    height: 44,
    marginRight: -9,
    borderRadius: '50%',
    color: cssVarV2('text/tertiary'),
    ':hover': {
      color: primary,
      background: cssVarV2('layer/background/hoverOverlay'),
    },
    selectors: { '&[aria-pressed="true"]': { color: '#e89a22' } },
  },
]);
