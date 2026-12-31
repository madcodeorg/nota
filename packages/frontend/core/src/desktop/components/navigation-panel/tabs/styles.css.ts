import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

import * as emptySectionStyles from '../layouts/empty-section.css';

export const root = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
});

export const segmentRow = style({
  display: 'flex',
  alignItems: 'center',
  gap: 4,
});

export const segmentTrack = style({
  flex: 1,
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  padding: 2,
  borderRadius: 9,
  background: cssVarV2('layer/background/hoverOverlay'),
});

export const segmentButton = style({
  position: 'relative',
  flex: '1 1 0',
  minWidth: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 4,
  height: 26,
  padding: '0 6px',
  borderRadius: 7,
  border: 'none',
  background: 'transparent',
  color: cssVarV2('text/secondary'),
  fontFamily: 'inherit',
  fontSize: 12,
  fontWeight: 500,
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  cursor: 'pointer',
  transition:
    'background-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
  selectors: {
    '&:hover': {
      color: cssVarV2('text/primary'),
    },
    '&[data-active="true"]': {
      background: cssVarV2('layer/background/primary'),
      color: cssVarV2('text/primary'),
      fontWeight: 600,
      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.08)',
    },
    '[data-theme="dark"] &[data-active="true"]': {
      background: 'rgba(255, 255, 255, 0.1)',
      color: cssVarV2('text/primary'),
      boxShadow: '0 1px 2px rgba(0, 0, 0, 0.28)',
    },
    '&[data-dragged-over="true"]': {
      background: 'var(--nota-sidebar-active)',
      color: cssVarV2('text/primary'),
    },
    '&:focus-visible': {
      outline: `2px solid ${cssVarV2('layer/insideBorder/primaryBorder')}`,
      outlineOffset: -1,
    },
  },
});

export const iconSegmentButton = style([
  segmentButton,
  {
    flex: '0 0 auto',
    minWidth: 26,
    padding: '0 6px',
  },
]);

export const segmentLabel = style({
  overflow: 'hidden',
  textOverflow: 'ellipsis',
});

export const segmentCount = style({
  flexShrink: 0,
  fontSize: 10.5,
  fontWeight: 600,
  color: cssVarV2('text/tertiary'),
  lineHeight: 1,
});

export const addButton = style({
  width: 28,
  height: 28,
  borderRadius: 7,
  flexShrink: 0,
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  border: 'none',
  background: 'transparent',
  color: cssVarV2('text/secondary'),
  cursor: 'pointer',
  padding: 0,
  transition: 'background-color 140ms ease, color 140ms ease',
  selectors: {
    '&:hover': {
      background: cssVarV2('layer/background/hoverOverlay'),
      color: cssVarV2('text/primary'),
    },
    '&:focus-visible': {
      outline: `2px solid ${cssVarV2('layer/insideBorder/primaryBorder')}`,
      outlineOffset: 1,
    },
  },
});

export const panelContent = style({
  display: 'flex',
  flexDirection: 'column',
  minHeight: 28,
});

globalStyle(`${panelContent} ${emptySectionStyles.content}`, {
  alignItems: 'flex-start',
  textAlign: 'left',
  padding: '6px 8px',
  borderRadius: 'var(--nota-control-radius, 8px)',
  background: 'transparent',
  border: 'none',
});

export const createTips = style({
  fontSize: 12,
  lineHeight: '20px',
  color: cssVarV2('text/secondary'),
});
