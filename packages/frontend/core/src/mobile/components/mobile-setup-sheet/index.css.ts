import { globalStyle, keyframes, style } from '@vanilla-extract/css';

const enter = keyframes({
  from: { opacity: 0, transform: 'translateY(12px)' },
  to: { opacity: 1, transform: 'translateY(0)' },
});

export const root = style({
  vars: {
    '--setup-ink': '#1f2522',
    '--setup-muted': '#52605b',
    '--setup-accent': '#28755d',
    '--setup-tint': '#e6efeb',
    '--setup-paper': '#fff',
    '--affine-v2-text-secondary': '#52605b',
  },
  selectors: {
    '[data-theme="dark"] &': {
      vars: {
        '--setup-ink': '#f3f7f5',
        '--setup-muted': '#bccac4',
        '--setup-accent': '#99e2c4',
        '--setup-tint': '#33433e',
        '--setup-paper': '#191e1b',
        '--affine-v2-text-secondary': '#bccac4',
      },
    },
  },
  display: 'flex',
  flexDirection: 'column',
  background: 'var(--setup-paper)',
  color: 'var(--setup-ink)',
  fontFamily: 'var(--affine-font-sans-family)',
  height: '100%',
});

const action = style({
  cursor: 'pointer',
  padding: 0,
  minHeight: 44,
  minWidth: 44,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  color: 'inherit',
  fontFamily: 'inherit',
  fontSize: 15,
  fontWeight: 600,
  background: 'transparent',
  border: 0,
  borderRadius: 10,
  ':focus-visible': {
    outline: '2px solid var(--setup-accent)',
    outlineOffset: 2,
  },
  ':active': { opacity: 0.75 },
});

export const header = style({
  display: 'grid',
  gridTemplateColumns: '1fr auto 1fr',
  alignItems: 'center',
  padding: '6px 18px 6px 12px',
});

export const back = style([action, { justifySelf: 'start' }]);
export const skip = style([
  action,
  {
    gridColumn: 3,
    justifySelf: 'end',
    color: 'var(--setup-muted)',
    fontSize: 14,
  },
]);
export const progress = style({
  gridColumn: 2,
  display: 'flex',
  gap: 5,
});

export const segment = style({
  width: 26,
  height: 4,
  borderRadius: 2,
  backgroundColor: 'var(--setup-tint)',
  selectors: {
    '&[data-filled="true"]': { backgroundColor: 'var(--setup-accent)' },
  },
  '@media': {
    '(prefers-reduced-motion: no-preference)': {
      transition: 'background-color 240ms ease-out',
    },
  },
});

export const page = style({
  minHeight: 0,
  flex: 1,
  overflowY: 'auto',
  overscrollBehavior: 'contain',
  '@media': {
    '(prefers-reduced-motion: no-preference)': {
      animation: `${enter} 320ms cubic-bezier(.2,.8,.2,1)`,
    },
  },
});

export const content = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 20,
  padding: '24px clamp(16px, 6vw, 28px)',
});

export const title = style({
  margin: 0,
  fontFamily: 'var(--affine-font-serif-family)',
  fontSize: 'clamp(27px, 7.9vw, 34px)',
  lineHeight: 1.14,
  fontWeight: 600,
  letterSpacing: '-0.035em',
  textWrap: 'balance',
});

export const subtitle = style({
  margin: '-8px 0 4px',
  fontSize: 16,
  lineHeight: 1.5,
  color: 'var(--setup-muted)',
});

export const feature = style({
  display: 'grid',
  gridTemplateColumns: '24px 1fr',
  alignItems: 'start',
  gap: 14,
  fontSize: 15,
  lineHeight: 1.45,
});

globalStyle(`${feature} > svg`, { color: 'var(--setup-accent)' });
export const caption = style({
  color: 'var(--setup-muted)',
  display: 'block',
  fontSize: 14,
  fontWeight: 400,
  lineHeight: 1.45,
  margin: '2px 0 0',
});

export const importAction = style([
  action,
  feature,
  {
    gridTemplateColumns: '24px 1fr 18px',
    alignItems: 'center',
    textAlign: 'left',
    paddingBottom: 20,
    borderBottom: '1px solid var(--setup-tint)',
    borderRadius: 0,
  },
]);

export const summary = style([
  action,
  {
    listStyle: 'none',
    textAlign: 'left',
    justifyContent: 'space-between',
    fontSize: 14,
    color: 'var(--setup-accent)',
  },
]);
globalStyle(`${summary}::-webkit-details-marker`, { display: 'none' });
export const chevron = style({
  selectors: { 'details[open] &': { transform: 'rotate(180deg)' } },
});

export const footer = style({
  padding: '14px clamp(16px, 6vw, 28px) 22px',
  borderTop: '1px solid var(--setup-tint)',
});
export const primary = style([
  action,
  {
    backgroundColor: 'var(--setup-accent)',
    color: 'var(--setup-paper)',
    borderRadius: 14,
    minHeight: 52,
    fontSize: 16,
    width: '100%',
  },
]);
