import { globalStyle, style } from '@vanilla-extract/css';

import * as tree from '../../components/navigation/tree/node.css';
import { container as swipeContainer } from '../../components/swipe-menu/styles.css';

export const root = style({
  padding: '0 20px 24px',
  maxWidth: 860,
  width: '100%',
  margin: '18px auto 0',
});

export const compactRoot = style({
  padding: '4px 4px 12px',
  width: '100%',
});

export const segmentRow = style({
  display: 'flex',
  alignItems: 'center',
  borderBottom: '1px solid var(--affine-border-color)',
});

export const segmentTrack = style({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  gap: 'clamp(12px, 5.5vw, 22px)',
  selectors: {
    [`${compactRoot} &`]: { gap: 12 },
  },
});

export const segmentButton = style({
  position: 'relative',
  minHeight: 46,
  padding: 0,
  border: 0,
  background: 'transparent',
  fontFamily: 'inherit',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 15,
  letterSpacing: '-0.023em',
  fontWeight: 520,
  cursor: 'pointer',
  ':focus-visible': { outline: '2px solid var(--nota-accent)' },
  selectors: {
    '&[aria-selected="true"]': {
      color: 'var(--affine-text-primary-color)',
      fontWeight: 640,
    },
    '&[aria-selected="true"]::after': {
      content: '""',
      position: 'absolute',
      bottom: -1,
      left: 0,
      right: 0,
      height: 2.5,
      borderRadius: 2,
      background: 'var(--nota-accent)',
    },
    [`${compactRoot} &`]: { fontSize: 12.5, minHeight: 38 },
  },
});

export const addButton = style({
  width: 44,
  height: 44,
  marginRight: -10,
  padding: 0,
  borderRadius: 10,
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 0,
  background: 'transparent',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 21,
  cursor: 'pointer',
  ':active': {
    background: 'var(--affine-hover-color)',
    color: 'var(--nota-accent)',
  },
  ':focus-visible': { outline: '2px solid var(--nota-accent)' },
  selectors: {
    [`${compactRoot} &`]: {
      marginRight: 0,
      width: 34,
      height: 38,
      fontSize: 18,
    },
  },
});

export const panelContent = style({
  display: 'flex',
  flexDirection: 'column',
});

globalStyle(`${root} ${tree.itemRoot}`, {
  minHeight: 62,
  padding: '8px 0',
  marginTop: 0,
});

globalStyle(`${root} ${tree.itemMain}`, { gap: 12 });

globalStyle(`${root} ${tree.itemContent}`, {
  fontSize: 15,
  fontWeight: 520,
  letterSpacing: '-0.02em',
});

globalStyle(`${root} ${tree.iconContainer}`, {
  width: 34,
  height: 34,
  borderRadius: 10,
  fontSize: 21,
  background: 'var(--affine-background-secondary-color)',
});

const folderIcon = `${root} [data-role="navigation-panel-folder"] > ${swipeContainer} ${tree.iconContainer}`;
globalStyle(folderIcon, {
  color: '#aa7331',
  background: '#fcf2dc',
});
globalStyle(`[data-theme="dark"] ${folderIcon}`, {
  color: '#f0ba62',
  background: '#382f27',
});

export const emptyHint = style({
  padding: '18px 0',
  color: 'var(--affine-text-secondary-color)',
  fontSize: 14,
  lineHeight: '20px',
});
