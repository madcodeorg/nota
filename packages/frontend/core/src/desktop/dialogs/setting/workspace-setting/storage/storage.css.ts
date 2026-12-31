import { cssVarV2 } from '@toeverything/theme/v2';
import { createVar, globalStyle, keyframes, style } from '@vanilla-extract/css';

const ink = createVar();
const muted = createVar();
const jade = createVar();
const tint = createVar();
const surface = cssVarV2('layer/background/primary');
const line = `1px solid ${cssVarV2('layer/insideBorder/border')}`;
const focus = { outline: `2px solid ${jade}`, outlineOffset: -2 };

const theme = style({
  vars: {
    [ink]: '#1f2522',
    [muted]: '#52605b',
    [jade]: '#28755d',
    [tint]: '#e6efeb',
  },
  selectors: {
    '[data-theme="dark"] &': {
      vars: {
        [ink]: '#f1f6f3',
        [muted]: '#bdcac4',
        [jade]: '#84d5b4',
        [tint]: '#203831',
      },
    },
  },
  color: ink,
  fontFamily: 'var(--affine-font-sans-family)',
  overflowWrap: 'anywhere',
});

export const settings = style([theme, { display: 'grid', gap: 22 }]);
export const header = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 12,
});
export const title = style({
  fontFamily: 'var(--affine-font-serif-family)',
  fontSize: 30,
  lineHeight: 1.2,
  letterSpacing: '-0.035em',
  fontWeight: 600,
  margin: 0,
  color: ink,
});
export const apps = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '8px 11px',
  fontSize: 13,
  fontWeight: 600,
  color: jade,
  background: tint,
  border: 0,
  borderRadius: 9,
  cursor: 'pointer',
  ':hover': { textDecoration: 'underline' },
  ':focus-visible': focus,
});
export const sectionTitle = style({
  fontSize: 16,
  lineHeight: 1.4,
  letterSpacing: '-0.015em',
  color: ink,
  fontWeight: 600,
  margin: '0 0 8px',
});
export const description = style({
  color: muted,
  display: 'block',
  fontSize: 13,
  lineHeight: 1.5,
  fontWeight: 400,
});

const group = style({
  width: '100%',
  boxSizing: 'border-box',
  background: surface,
  border: line,
  borderRadius: 15,
  paddingInline: 'clamp(12px, 3.2vw, 20px)',
  containerType: 'inline-size',
});
export const local = group;
export const providers = style([theme, group]);
export const provider = style({ selectors: { '& + &': { borderTop: line } } });
const control = style({
  display: 'grid',
  gridTemplateColumns: 'auto minmax(0, 1fr) auto',
  gap: 12,
  alignItems: 'center',
  cursor: 'pointer',
  border: 0,
  background: 'transparent',
  borderRadius: 0,
  width: '100%',
  textAlign: 'left',
  color: ink,
  fontFamily: 'inherit',
  ':focus-visible': focus,
  ':hover': { color: jade },
});
export const providerButton = style([control, { padding: '11px 0' }]);
export const providerInfo = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 10,
  '@container': {
    '(max-width: 350px)': {
      flexDirection: 'column',
      alignItems: 'start',
      gap: 2,
    },
  },
});
export const providerDescription = style([
  description,
  {
    minWidth: 0,
    fontSize: 12.5,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: '100%',
  },
]);
export const providerName = style({
  fontSize: 14,
  fontWeight: 550,
  lineHeight: 1.4,
  flexShrink: 0,
});
export const providerIcon = style({
  display: 'grid',
  placeItems: 'center',
  width: 34,
  height: 34,
  color: jade,
  background: tint,
  borderRadius: 12,
  selectors: {
    '&[data-provider="google-drive"]': {
      background: '#eaf0fc',
      color: '#335fa7',
    },
    '[data-theme="dark"] &[data-provider="google-drive"]': {
      background: '#243046',
      color: '#a8c8ff',
    },
  },
});
export const caret = style({
  color: muted,
  selectors: {
    'button[aria-expanded=true] &': { transform: 'rotate(180deg)' },
  },
  '@media': {
    '(prefers-reduced-motion: no-preference)': {
      transition: 'transform 180ms ease',
    },
  },
});
const reveal = keyframes({
  from: { opacity: 0, transform: 'translateY(-5px)' },
  to: { opacity: 1, transform: 'translateY(0)' },
});
export const providerBody = style({
  paddingBottom: 18,
  selectors: { '&[hidden]': { display: 'none' } },
  '@media': {
    '(prefers-reduced-motion: no-preference)': {
      animation: `${reveal} 210ms ease-out`,
    },
  },
});
globalStyle(`${providerBody} .two-col`, {
  '@container': {
    '(max-width: 480px)': {
      flexDirection: 'column',
      alignItems: 'stretch',
      gap: 10,
    },
  },
});
globalStyle(`${providerBody} .two-col .left-col`, {
  '@container': { '(max-width: 480px)': { maxWidth: '100%' } },
});
globalStyle(`${providerBody} .left-col .desc`, { color: muted, fontSize: 13 });
globalStyle(`${providerBody} button`, {
  '@container': { '(max-width: 480px)': { minHeight: 40 } },
});
export const action = style([
  control,
  {
    padding: '14px 0',
    selectors: {
      'details + details > &, details > summary + &': { borderTop: line },
    },
    fontSize: 14,
    fontWeight: 600,
    listStyle: 'none',
  },
]);
globalStyle(`${action}::-webkit-details-marker`, { display: 'none' });
globalStyle(`${action} > svg:first-child`, { color: jade });
globalStyle(`${action} > svg:last-child`, { color: muted });
globalStyle(`details[open] > ${action} > svg:last-child`, {
  transform: 'rotate(180deg)',
});
export const stack = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
});
export const panelCard = style([
  theme,
  stack,
  { maxWidth: 440, marginInline: 'auto', paddingBlock: 8, gap: 14 },
]);
export const row = style({
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 8,
});
export const privacyConsent = style([
  description,
  {
    display: 'flex',
    gap: 8,
    alignItems: 'center',
    minHeight: 28,
    cursor: 'pointer',
  },
]);
globalStyle(`${privacyConsent} input[type="checkbox"]`, {
  // Restore the native checkbox hidden by the app-wide input reset.
  WebkitAppearance: 'checkbox',
  appearance: 'auto',
  outline: 'revert',
  width: 18,
  height: 18,
  margin: 0,
  flex: '0 0 18px',
  accentColor: jade,
  cursor: 'pointer',
});
export const policyNotice = style([
  description,
  { margin: 0, fontSize: 12, textAlign: 'center', textWrap: 'balance' },
]);
export const appleNotice = style([policyNotice, { marginTop: 6 }]);
globalStyle(`${privacyConsent} a, ${policyNotice} a`, {
  color: jade,
  textDecoration: 'underline',
  textUnderlineOffset: 2,
});
export const authPanel = style([
  theme,
  stack,
  {
    width: '100%',
    maxWidth: 368,
    minWidth: 0,
    marginInline: 'auto',
    paddingBlock: '16px 12px',
    gap: 12,
    textAlign: 'left',
  },
]);
export const authHeader = style({ textAlign: 'center', paddingBottom: 3 });
export const authTitle = style([title, { fontSize: 28, lineHeight: 1.18 }]);
export const authCaption = style([
  description,
  { margin: '7px 0 0', textWrap: 'balance' },
]);
export const authForm = style([stack, { gap: 12 }]);
export const authField = style([
  stack,
  { gap: 6, fontSize: 13, fontWeight: 550, color: ink },
]);
globalStyle(`${authField} input`, {
  minHeight: 44,
  fontWeight: 400,
  lineHeight: 1.4,
});
globalStyle(`${authField} input:focus-visible`, {
  outline: `2px solid ${jade}`,
  outlineOffset: 1,
});
export const fieldHeader = style([row, { justifyContent: 'space-between' }]);
export const passwordField = style({ position: 'relative' });
globalStyle(`${passwordField} input`, { paddingRight: 46 });
export const authLink = style({
  font: 'inherit',
  fontWeight: 600,
  fontSize: 13,
  lineHeight: 1.5,
  color: jade,
  background: 'none',
  border: 0,
  padding: 0,
  cursor: 'pointer',
  textUnderlineOffset: 3,
  ':hover': { textDecoration: 'underline' },
  ':focus-visible': { ...focus, outlineOffset: 3 },
  ':disabled': { cursor: 'default', opacity: 0.65 },
});
export const passwordToggle = style([
  authLink,
  {
    position: 'absolute',
    insetBlock: 0,
    right: 0,
    width: 44,
    display: 'grid',
    placeItems: 'center',
    color: muted,
    borderRadius: 8,
    ':hover': { color: jade },
  },
]);
const authAction = style({
  width: '100%',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  minHeight: 44,
  fontFamily: 'inherit',
  fontWeight: 600,
  fontSize: 14,
  padding: '10px 12px',
  gap: 10,
  borderRadius: 10,
  cursor: 'pointer',
  border: line,
  ':focus-visible': { ...focus, outlineOffset: 3 },
  ':disabled': { cursor: 'not-allowed', opacity: 0.62 },
});
export const appleLogin = style([
  authAction,
  {
    minWidth: 140,
    paddingInline: '8%',
    fontFamily: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif',
    fontWeight: 500,
    fontSize: 17,
    gap: 6,
    background: '#000',
    color: '#fff',
    borderColor: 'transparent',
    selectors: {
      '[data-theme="dark"] &': { background: '#fff', color: '#000' },
    },
  },
]);
export const googleLogin = style([
  authAction,
  {
    background: surface,
    color: ink,
    selectors: { '&:hover:enabled': { background: tint } },
  },
]);
export const emailLogin = style([
  authAction,
  {
    background: jade,
    color: surface,
    borderColor: 'transparent',
    marginTop: 3,
    selectors: { '&:hover:enabled': { filter: 'brightness(0.92)' } },
  },
]);
export const authDivider = style([
  description,
  {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    fontSize: 12,
    '::before': { content: '""', flex: 1, borderTop: line },
    '::after': { content: '""', flex: 1, borderTop: line },
  },
]);
export const authFooter = style([
  row,
  description,
  {
    display: 'flex',
    gap: '6px 10px',
    justifyContent: 'center',
  },
]);
export const planCard = style([
  theme,
  stack,
  {
    paddingBlock: 16,
    marginBlock: 16,
    borderBlock: line,
  },
]);
export const planHeader = style([row, { justifyContent: 'space-between' }]);
export const pillSync = style({ color: jade, fontWeight: 600, fontSize: 13 });
export const planTitle = style({
  fontSize: 14,
  fontWeight: 600,
  margin: 0,
  color: ink,
});
export const quotaMeta = style([planHeader, { fontSize: 13, color: muted }]);
export const deviceList = style([
  stack,
  { margin: 0, padding: 0, listStyle: 'none' },
]);
export const quotaTrack = style({
  height: 7,
  borderRadius: 8,
  background: cssVarV2('layer/background/tertiary'),
  overflow: 'hidden',
});
export const quotaFill = style({
  height: '100%',
  borderRadius: 8,
  background: jade,
  '@media': {
    '(prefers-reduced-motion: no-preference)': {
      transition: 'width 250ms ease',
    },
  },
});
export const upgradeRow = style([planHeader, { paddingTop: 4 }]);
export const input = style({
  width: '100%',
  minWidth: 0,
  boxSizing: 'border-box',
  padding: '10px 12px',
  borderRadius: 9,
  border: line,
  background: surface,
  color: cssVarV2('text/primary'),
  fontSize: 14,
  '::placeholder': { color: muted, opacity: 1 },
  ':focus-visible': { outline: '2px solid currentColor', outlineOffset: 1 },
  '@media': { '(pointer: coarse)': { fontSize: 16 } },
});
export const emailCode = style([
  input,
  {
    fontVariantNumeric: 'tabular-nums',
    fontSize: 18,
    letterSpacing: '0.2em',
    textAlign: 'center',
    direction: 'ltr',
    '::placeholder': { fontSize: 14, letterSpacing: 'normal' },
  },
]);
export const select = style([
  input,
  { width: 'auto', maxWidth: '100%', padding: '6px 10px' },
]);
export const subtleNote = style([description, { fontSize: 12.5 }]);
export const recoveryCode = style({
  padding: '10px 12px',
  borderRadius: 8,
  background: tint,
  fontSize: 13,
  fontFamily: 'monospace',
  wordBreak: 'break-all',
  userSelect: 'all',
  color: ink,
});
export const statusText = style({
  margin: '8px 0 0',
  fontSize: 13,
  color: cssVarV2('text/secondary'),
});
export const errorText = style([
  statusText,
  { color: cssVarV2('status/error') },
]);

export const pairing = style({
  display: 'grid',
  justifyItems: 'start',
  gap: 10,
  paddingBlock: 12,
  fontSize: 14,
});

export const pairingMedia = style({
  width: 'min(228px, 100%)',
  aspectRatio: '1',
  objectFit: 'cover',
  borderRadius: 12,
  justifySelf: 'center',
});
