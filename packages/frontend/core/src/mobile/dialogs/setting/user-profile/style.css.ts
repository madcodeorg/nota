import {
  bodyRegular,
  subHeadlineRegular,
} from '@toeverything/theme/typography';
import { cssVarV2 } from '@toeverything/theme/v2';
import { style } from '@vanilla-extract/css';

export const profile = style({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  width: '100%',
  padding: '12px 10px',
  background: 'transparent',
  border: 0,
  textAlign: 'left',
  cursor: 'pointer',
  ':focus-visible': { outline: '2px solid currentColor', outlineOffset: -2 },
});

export const signInAvatar = style({
  display: 'grid',
  placeItems: 'center',
  flexShrink: 0,
  width: 44,
  height: 44,
  borderRadius: '50%',
  fontSize: 24,
  color: cssVarV2('icon/primary'),
  background: cssVarV2('layer/background/hoverOverlay'),
});

export const content = style({
  width: 0,
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
});

const ellipsis = style({
  textOverflow: 'ellipsis',
  overflow: 'hidden',
  whiteSpace: 'nowrap',
});

export const title = style([
  ellipsis,
  bodyRegular,
  { color: cssVarV2('text/primary') },
]);

export const caption = style([
  ellipsis,
  subHeadlineRegular,
  { color: cssVarV2('text/secondary') },
]);

export const suffixIcon = style({
  fontSize: 22,
  color: cssVarV2('icon/secondary'),
});
