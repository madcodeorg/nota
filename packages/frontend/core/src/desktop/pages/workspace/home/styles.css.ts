import { cssVarV2 } from '@toeverything/theme/v2';
import { style } from '@vanilla-extract/css';

export const scroll = style({
  width: '100%',
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  scrollbarWidth: 'thin',
  containerType: 'inline-size',
});

export const body = style({
  width: '87%',
  maxWidth: 1100,
  margin: '0 auto 60px',
  color: cssVarV2('text/primary'),
  '@container': {
    '(width < 600px)': { width: 'calc(100% - 40px)' },
  },
});

export const titleBar = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
});

export const title = style({
  margin: 0,
  fontFamily: 'Lora, Georgia, serif',
  fontSize: 'clamp(32px, 4.6cqw, 42px)',
  lineHeight: 1.22,
  letterSpacing: '-0.048em',
  fontWeight: 700,
});

export const create = style({
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 8,
  minHeight: 40,
  color: '#fff',
  background: 'var(--nota-accent)',
  padding: '0 16px',
  borderRadius: 11,
  border: 0,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 15,
  fontWeight: 610,
  letterSpacing: '-0.015em',
  ':hover': { filter: 'brightness(0.94)' },
  ':focus-visible': {
    outline: '2px solid var(--nota-accent)',
    outlineOffset: 3,
  },
});
