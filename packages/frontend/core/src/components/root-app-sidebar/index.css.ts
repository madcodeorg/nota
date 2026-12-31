import { cssVar } from '@toeverything/theme';
import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

const border = '1px solid ' + cssVarV2('layer/insideBorder/border');
const compact = '[data-compact="true"] &';
const accent = 'var(--nota-accent)';

export const shell = style({
  display: 'flex',
  flex: '1 1 auto',
  flexDirection: 'column',
  minHeight: 0,
  margin: '0 -8px -8px',
});

export const navigation = style({
  display: 'flex',
  flex: '1 1 auto',
  flexDirection: 'column',
  minHeight: 0,
  minWidth: 0,
  padding: '4px 12px 0',
  fontSize: 14,
  color: cssVarV2('text/primary'),
  selectors: {
    '&[data-compact="true"]': { padding: '4px 7px 0' },
  },
});

export const brand = style({
  display: 'flex',
  flexShrink: 0,
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '4px 6px',
  minHeight: 42,
  selectors: { [compact]: { justifyContent: 'center' } },
});

export const workspace = style({
  selectors: {
    [navigation + ' &']: {
      height: 38,
      flexShrink: 0,
      borderRadius: 9,
      padding: '0 8px',
    },
    [navigation + '[data-compact="true"] &']: { padding: '0 6px' },
  },
});

export const actions = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  margin: '8px 0 12px',
  flex: '0 0 auto',
  selectors: {
    [compact]: { flexDirection: 'column', gap: 6 },
  },
});

export const compose = style({
  selectors: {
    [actions + ' &']: {
      flexShrink: 0,
      width: 36,
      height: 36,
      minWidth: 36,
      padding: 0,
      borderRadius: 10,
      background: accent,
      border: 'none',
      color: 'white',
    },
    [actions + ' &:hover']: {
      background: 'color-mix(in srgb, var(--nota-accent) 92%, black)',
    },
  },
});
globalStyle(actions + ' ' + compose + ' svg', { color: 'white' });

export const scrollArea = style({
  flex: '1 1 auto',
  minHeight: 0,
  overflowY: 'auto',
  overflowX: 'hidden',
  scrollbarWidth: 'thin',
  scrollbarColor: 'transparent transparent',
  margin: '0 -8px 6px',
  padding: '0 8px',
  selectors: {
    '&:hover': { scrollbarColor: cssVar('hoverColor') + ' transparent' },
    [compact]: { margin: '0 0 4px', padding: 0, scrollbarWidth: 'none' },
  },
});

export const primary = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
});

export const sections = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  padding: '10px 0 8px',
  marginTop: 12,
  borderTop: border,
});

export const favoriteTarget = style({
  borderRadius: 9,
  selectors: {
    '&[data-dragged-over="true"]': { boxShadow: 'inset 0 0 0 1px ' + accent },
  },
});

export const navRow = style({
  display: 'flex',
  position: 'relative',
  flexShrink: 0,
  alignItems: 'center',
  minHeight: 36,
  borderRadius: 9,
  fontWeight: 470,
  color: cssVarV2('text/primary'),
  selectors: {
    '&:hover, &[data-menu-open="true"]': { background: cssVar('hoverColor') },
    '&[data-active="true"]': {
      background: 'color-mix(in srgb, var(--nota-accent) 13%, transparent)',
      color:
        'color-mix(in srgb, var(--nota-accent) 76%, ' +
        cssVarV2('text/primary') +
        ')',
      fontWeight: 615,
    },
    [compact]: { minHeight: 38 },
    [sections + ' &']: { minHeight: 33 },
  },
});

const button = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: 0,
  font: 'inherit',
  border: 0,
  padding: 0,
  color: 'inherit',
  borderRadius: 8,
  background: 'transparent',
  cursor: 'pointer',
  ':focus-visible': { outline: '2px solid ' + accent, outlineOffset: -2 },
});

export const navLink = style([
  button,
  {
    flex: 1,
    gap: 12,
    padding: '0 10px',
    minHeight: 'inherit',
    justifyContent: 'flex-start',
    selectors: {
      [compact]: { padding: 0, justifyContent: 'center' },
      [sections + ' &']: { padding: '0 8px', gap: 10 },
    },
  },
]);
globalStyle(navLink + ' svg', { flexShrink: 0, strokeWidth: 1.8 });
globalStyle(navLink + ':not([aria-current]) > svg', {
  color: cssVarV2('icon/secondary'),
});

export const rowTitle = style({
  minWidth: 0,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  textAlign: 'left',
});

export const thumbnail = style({
  selectors: {
    [navLink + ' &']: {
      flex: '0 0 20px',
      width: 20,
      height: 20,
      overflow: 'hidden',
      borderRadius: 5,
      objectFit: 'cover',
    },
  },
});

export const rowAction = style([
  button,
  {
    flex: '0 0 24px',
    height: 24,
    marginRight: 6,
    opacity: 0,
    selectors: {
      [navRow + ':is(:hover,:focus-within,[data-menu-open="true"]) &']: {
        opacity: 1,
      },
      '&:hover': { background: cssVar('hoverColor') },
    },
    '@media': { '(hover: none)': { opacity: 1 } },
  },
]);

export const back = style([
  button,
  {
    margin: 8,
    minHeight: 34,
    gap: 8,
    fontSize: 14,
    fontWeight: 500,
    ':hover': { background: cssVar('hoverColor') },
  },
]);

export const footer = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  borderTop: border,
  padding: '8px 2px 4px',
  marginTop: 6,
  flexShrink: 0,
  selectors: {
    [compact]: { flexDirection: 'column', gap: 10, paddingTop: 12 },
  },
});

export const settings = style([
  button,
  {
    flex: '0 0 32px',
    width: 32,
    height: 32,
    color: cssVarV2('text/secondary'),
    ':hover': {
      color: cssVarV2('text/primary'),
      background: cssVar('hoverColor'),
    },
  },
]);

export const pagePanel = style({
  height: '100%',
  minHeight: 0,
});
globalStyle(`${pagePanel} [data-testid="right-sidebar-close"]`, {
  display: 'none',
});

export const aiPanelHost = style({
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
  selectors: {
    '&[data-hidden="true"]': {
      display: 'none',
    },
  },
});

export const aiPanel = style({
  flex: '1 1 auto',
  minHeight: 0,
  display: 'flex',
  flexDirection: 'column',
});

export const aiPanelFallback = style({
  padding: '0 6px',
});

export const historyRoot = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  minHeight: 0,
});

export const historyHeader = style({
  padding: '6px 6px 4px',
});

export const historyTitle = style({
  color: cssVar('textPrimaryColor'),
  fontSize: 13,
  fontWeight: 650,
  lineHeight: 1.2,
});

export const historyCount = style({
  marginTop: 3,
  color: cssVar('textSecondaryColor'),
  fontSize: 12,
  lineHeight: 1.2,
});

export const historyList = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
});

export const historyItem = style({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  gap: 4,
  width: '100%',
  minHeight: 66,
  padding: '10px',
  border: '1px solid transparent',
  borderRadius: 'var(--nota-row-radius, 10px)',
  background: 'transparent',
  color: cssVar('textPrimaryColor'),
  cursor: 'pointer',
  fontFamily: 'inherit',
  textAlign: 'left',
  selectors: {
    '&:hover': {
      background: cssVar('hoverColor'),
    },
    '&[data-selected="true"]': {
      background: cssVar('backgroundPrimaryColor'),
      borderColor: cssVar('borderColor'),
    },
  },
});

export const historyItemRow = style({
  position: 'relative',
});

export const historyItemMenu = style({
  position: 'absolute',
  top: 8,
  right: 8,
  opacity: 0,
  pointerEvents: 'none',
  transition: 'opacity .12s ease',
  selectors: {
    [`${historyItemRow}:is(:hover, :focus-within, [data-menu-open="true"]) &`]:
      {
        opacity: 1,
        pointerEvents: 'auto',
      },
  },
});

export const historyItemPin = style({
  marginRight: 4,
  verticalAlign: '-1px',
  color: cssVar('textSecondaryColor'),
});

export const historyItemTitle = style({
  paddingRight: 24,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 13,
  fontWeight: 600,
  lineHeight: 1.25,
});

export const historyItemMeta = style({
  color: cssVar('textSecondaryColor'),
  fontSize: 12,
  lineHeight: 1.25,
});

export const historyItemLink = style({
  alignSelf: 'flex-start',
  color: cssVar('linkColor'),
  fontSize: 12,
  fontWeight: 560,
  lineHeight: 1.25,
});

export const historyEmpty = style({
  padding: '12px 10px',
  color: cssVar('textSecondaryColor'),
  fontSize: 12,
  lineHeight: 1.4,
});

export const historyMoreButton = style({
  height: 34,
  margin: '6px 4px 0',
  border: `1px solid ${cssVar('borderColor')}`,
  borderRadius: 8,
  background: cssVar('backgroundPrimaryColor'),
  color: cssVar('textPrimaryColor'),
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 13,
  fontWeight: 560,
  selectors: {
    '&:hover': {
      background: cssVar('hoverColor'),
    },
  },
});

export const searchBar = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  flex: '1 1 auto',
  minWidth: 0,
  height: 36,
  padding: '0 10px',
  border: 'none',
  borderRadius: 'var(--nota-control-radius, 8px)',
  background: cssVarV2('layer/background/primary'),
  boxShadow: 'inset 0 0 0 1px ' + cssVarV2('layer/insideBorder/border'),
  color: cssVarV2('text/secondary'),
  fontFamily: 'inherit',
  fontSize: 14,
  cursor: 'pointer',
  transition: 'background-color 140ms ease, color 140ms ease',
  selectors: {
    [compact]: {
      width: 36,
      flex: '0 0 36px',
      padding: 0,
      justifyContent: 'center',
    },
    '&:hover': {
      color: cssVarV2('text/primary'),
      background: 'var(--nota-sidebar-active)',
    },
    '&:focus-visible': {
      outline: `2px solid ${cssVarV2('layer/insideBorder/primaryBorder')}`,
      outlineOffset: 1,
    },
  },
});

export const searchBarIcon = style({
  flexShrink: 0,
  color: cssVarV2('icon/primary'),
});

export const searchBarLabel = style({
  flex: 1,
  textAlign: 'left',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
});

export const searchBarShortcut = style({
  flexShrink: 0,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: cssVarV2('text/tertiary'),
  fontFamily: 'inherit',
  fontSize: 11,
  fontWeight: 500,
  lineHeight: '16px',
});
