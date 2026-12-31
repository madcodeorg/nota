import { cssVarV2 } from '@toeverything/theme/v2';
import { createVar, keyframes, style } from '@vanilla-extract/css';

const ink = createVar();
const muted = createVar();
const jade = createVar();
const warning = createVar();

const text = style({
  vars: {
    [ink]: '#1f2522',
    [muted]: '#52605b',
    [jade]: '#28755d',
    [warning]: '#a04617',
  },
  selectors: {
    '[data-theme="dark"] &': {
      vars: {
        [ink]: '#f1f6f3',
        [muted]: '#bdcac4',
        [jade]: '#84d5b4',
        [warning]: '#ffbf8b',
      },
    },
  },
  fontFamily: 'var(--affine-font-sans-family)',
  color: ink,
  overflowWrap: 'anywhere',
});

export const panel = style([
  text,
  {
    containerType: 'inline-size',
    width: '100%',
  },
]);

export const row = style({
  display: 'grid',
  gridTemplateColumns: '20px minmax(0, 1fr) auto',
  alignItems: 'center',
  gap: '10px 12px',
  paddingBlock: 12,
  selectors: {
    '& + &': {
      borderTop: `1px solid ${cssVarV2('layer/insideBorder/border')}`,
    },
  },
  '@container': {
    '(max-width: 399px)': { gridTemplateColumns: '20px minmax(0, 1fr)' },
  },
});

export const action = style({
  '@container': {
    '(max-width: 399px)': {
      gridColumn: 2,
      justifySelf: 'start',
      minHeight: 40,
    },
  },
  ':focus-visible': { outline: `2px solid ${jade}`, outlineOffset: 2 },
});

export const guide = style([
  text,
  {
    selectors: {
      '&&': {
        backgroundColor: cssVarV2('layer/background/primary'),
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        padding: '24px clamp(18px, 5vw, 30px)',
        borderRadius: 18,
      },
    },
  },
]);

export const title = style({
  selectors: {
    '&&': {
      margin: '0 24px 24px 0',
      color: ink,
      fontFamily: 'var(--affine-font-serif-family)',
      fontSize: 'clamp(22px, 5vw, 27px)',
      lineHeight: 1.18,
      letterSpacing: '-0.03em',
    },
  },
});

export const rules = style([
  text,
  {
    display: 'grid',
    gap: 21,
  },
]);

export const rule = style({
  display: 'grid',
  gridTemplateColumns: '22px minmax(0, 1fr)',
  gap: 12,
});

export const icon = style({
  alignSelf: 'start',
  color: jade,
});

export const label = style({
  margin: 0,
  fontSize: 14,
  fontWeight: 600,
  lineHeight: '20px',
  color: ink,
});

export const detail = style({
  margin: '3px 0 0',
  fontSize: 13,
  lineHeight: 1.5,
  color: muted,
});

export const error = style([detail, { color: warning }]);

export const example = style({
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  marginBlock: 10,
  fontSize: 14,
  fontWeight: 600,
  color: jade,
});

const strike = keyframes({
  from: { transform: 'scaleX(0)' },
  to: { transform: 'scaleX(1)' },
});

export const task = style({
  textDecoration: 'none',
  position: 'relative',
  '::after': {
    content: '""',
    position: 'absolute',
    inset: '50% 0 auto',
    height: 1,
    backgroundColor: 'currentColor',
    transformOrigin: 'left',
  },
  '@media': {
    '(prefers-reduced-motion: no-preference)': {
      '::after': {
        animation: `${strike} 440ms 650ms ease-in-out both`,
      },
    },
  },
});

export const footer = style({
  display: 'flex',
  justifyContent: 'flex-end',
  marginTop: 22,
});
