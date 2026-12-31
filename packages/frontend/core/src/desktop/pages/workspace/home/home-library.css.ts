import * as emptySection from '@nota/core/desktop/components/navigation-panel/layouts/empty-section.css';
import * as tree from '@nota/core/desktop/components/navigation-panel/tree/node.css';
import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

const secondary = cssVarV2('text/secondary');
const primary = cssVarV2('text/primary');
const hover = cssVarV2('layer/background/hoverOverlay');

export const library = style({
  marginTop: 26,
  color: primary,
  fontSize: 16,
});

const button = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'transparent',
  color: secondary,
  padding: 0,
  border: 0,
  font: 'inherit',
  cursor: 'pointer',
  ':focus-visible': {
    outline: '2px solid var(--nota-accent)',
    outlineOffset: 2,
  },
});

export const tabs = style({
  display: 'flex',
  alignItems: 'center',
  minHeight: 50,
  gap: 'clamp(12px, 3vw, 30px)',
  borderBottom: `1px solid ${cssVarV2('layer/insideBorder/border')}`,
  '@media': {
    '(max-width: 540px)': { gap: 12, fontSize: 14 },
  },
});

export const tab = style([
  button,
  {
    position: 'relative',
    alignSelf: 'stretch',
    fontWeight: 520,
    letterSpacing: '-0.023em',
    selectors: {
      '&:hover': { color: primary },
      '&[aria-pressed="true"]': { color: primary, fontWeight: 640 },
      '&[aria-pressed="true"]::after': {
        content: '""',
        position: 'absolute',
        inset: 'auto 0 -1px',
        height: 3,
        borderRadius: 2,
        background: 'var(--nota-accent)',
      },
    },
  },
]);

export const add = style([
  button,
  {
    width: 32,
    height: 32,
    marginLeft: 'auto',
    borderRadius: 8,
    ':hover': { color: primary, background: hover },
  },
]);

export const folder = style([
  button,
  {
    width: '100%',
    minHeight: 72,
    gap: 13,
    color: primary,
    fontWeight: 520,
    letterSpacing: '-0.02em',
    textAlign: 'left',
    borderRadius: 10,
    ':hover': { background: hover },
  },
]);

export const folderIcon = style({
  display: 'grid',
  placeItems: 'center',
  flexShrink: 0,
  width: 36,
  height: 36,
  borderRadius: 10,
  color: '#aa7331',
  background: '#fcf2dc',
  selectors: {
    '[data-theme="dark"] &': { color: '#f0ba62', background: '#382f27' },
  },
});

export const name = style({
  flex: 1,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

export const chevron = style({
  marginRight: 7,
  color: cssVarV2('text/tertiary'),
  selectors: {
    [`${folder}[aria-expanded="true"] &`]: { transform: 'rotate(90deg)' },
  },
});

export const children = style({ padding: '0 0 8px 28px' });
export const addNote = style([
  button,
  {
    gap: 6,
    padding: '8px 10px',
    borderRadius: 8,
    fontSize: 14,
    ':hover': { background: hover, color: primary },
  },
]);

export const empty = style({
  color: secondary,
  fontSize: 14,
  margin: '20px 0',
});

globalStyle(`${library} ${tree.itemRoot}`, {
  minHeight: 44,
  fontSize: 15,
});
globalStyle(`${library} ${emptySection.content}`, { padding: '20px 0' });
globalStyle(`${library} ${emptySection.message}`, {
  color: secondary,
  fontSize: 14,
});
