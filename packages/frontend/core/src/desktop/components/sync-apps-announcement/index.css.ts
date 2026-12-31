import { style } from '@vanilla-extract/css';

export const body = style({
  textAlign: 'center',
  padding: '26px clamp(20px, 5vw, 44px) 32px',
  color: 'var(--affine-v2-text-primary)',
  background: 'var(--affine-v2-layer-background-primary)',
});
export const title = style({
  margin: 0,
  fontFamily: 'var(--affine-font-serif-family)',
  fontSize: 'clamp(27px, 5vw, 36px)',
  fontWeight: 600,
  lineHeight: 1.2,
  letterSpacing: '-.04em',
  textWrap: 'balance',
});
export const subtitle = style({
  margin: '12px auto 0',
  maxWidth: 412,
  fontSize: 15,
  lineHeight: 1.55,
  color: 'color-mix(in srgb, currentColor 74%, transparent)',
  textWrap: 'pretty',
});
export const platforms = style({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  gap: 7,
  marginBottom: 12,
  fontSize: 14,
  fontWeight: 600,
});
export const divider = style({
  height: 14,
  width: 1,
  background: 'currentColor',
  opacity: 0.25,
  margin: '0 6px',
});
export const actions = style({
  display: 'flex',
  justifyContent: 'center',
  gap: 10,
  marginTop: 24,
  flexWrap: 'wrap',
});
export const action = style({
  minHeight: 44,
  flex: '1 1 130px',
  maxWidth: 198,
  fontSize: 14,
  fontWeight: 600,
  borderRadius: 11,
  border: 0,
  padding: '0 14px',
  cursor: 'pointer',
  color: 'inherit',
  background: 'var(--affine-v2-layer-background-secondary)',
  ':hover': { background: 'var(--affine-v2-layer-background-tertiary)' },
  ':focus-visible': { outline: '2px solid currentColor', outlineOffset: 3 },
});
export const primary = style([
  action,
  {
    color: '#fff',
    background: '#21614e',
    ':hover': { background: '#194f3f' },
    ':focus-visible': { outlineColor: '#56a48d' },
  },
]);
