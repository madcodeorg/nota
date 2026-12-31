import { bodyEmphasized, bodyRegular } from '@toeverything/theme/typography';
import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

export const brandTitle = style({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  color: cssVarV2('text/secondary'),
  fontSize: 16,
  fontWeight: 500,
  lineHeight: '20px',
});

globalStyle(`${brandTitle} > span`, {
  paddingInlineStart: 10,
  borderInlineStart: `1px solid ${cssVarV2('layer/insideBorder/border')}`,
});

export const pageTitle = style([bodyEmphasized]);

export const root = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 16,
  padding: '24px 16px',
  width: '100%',
  maxWidth: 720,
  margin: '0 auto',
});

export const baseSettingItem = style({
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  gap: 14,
  padding: '10px 10px',
});

export const setupAction = style([
  baseSettingItem,
  {
    background: 'transparent',
    border: 0,
    color: cssVarV2('text/secondary'),
    cursor: 'pointer',
    minHeight: 44,
    textAlign: 'start',
    ':focus-visible': { outline: '2px solid currentColor', outlineOffset: -2 },
  },
]);

export const baseSettingItemName = style([
  bodyRegular,
  {
    color: cssVarV2('text/primary'),
    flex: '1 1 auto',
    minWidth: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
  },
]);

export const baseSettingItemSubtitle = style({
  fontSize: 12,
  lineHeight: '16px',
  color: cssVarV2('text/secondary'),
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const baseSettingItemAction = style([
  bodyRegular,
  {
    color: cssVarV2('text/secondary'),
    whiteSpace: 'nowrap',
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
  },
]);

export const stackedSettingItem = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: '10px 10px',
});

export const stackedSettingHeader = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
});

export const settingStatusBadge = style({
  fontSize: 11.5,
  fontWeight: 600,
  color: 'var(--nota-accent)',
});

export const stackedInputRow = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  width: '100%',
});

export const settingInput = style({
  width: '100%',
  minWidth: 0,
  height: 36,
  padding: '6px 10px',
  borderRadius: 9,
  border: '1px solid var(--affine-border-color)',
  background: 'var(--affine-background-secondary-color)',
  color: 'var(--affine-text-primary-color)',
  fontSize: 13.5,
  outline: 'none',
  transition: 'border-color 140ms ease',
  ':focus': {
    borderColor: 'var(--nota-accent)',
  },
});

export const settingInlineInput = style([
  settingInput,
  {
    width: 176,
  },
]);

export const linkIcon = style({
  fontSize: 24,
  color: cssVarV2('icon/primary'),
});

export const syncSection = style({
  display: 'flex',
  flexDirection: 'column',
  padding: '0 4px',
  gap: 8,
  marginBottom: 8,
  color: cssVarV2('text/primary'),
  vars: { '--affine-v2-text-secondary': '#52605b' },
  selectors: {
    '[data-theme="dark"] &': {
      vars: { '--affine-v2-text-secondary': '#bccac4' },
    },
  },
});

export const syncTitle = style({
  fontFamily: 'var(--affine-font-serif-family)',
  fontSize: 22,
  fontWeight: 600,
  lineHeight: 1.25,
  letterSpacing: '-0.025em',
  margin: '0 0 6px',
});
