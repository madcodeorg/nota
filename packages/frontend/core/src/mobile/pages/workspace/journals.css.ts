import { cssVarV2 } from '@toeverything/theme/v2';
import { globalStyle, style } from '@vanilla-extract/css';

export const container = style({
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  minHeight: 0,
  overflowY: 'auto',
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
});

export const header = style({
  background: 'var(--affine-background-primary-color)',
  borderBottom: '1px solid var(--affine-border-color)',
});

export const headerTitle = style({
  color: 'var(--affine-text-primary-color)',
  fontSize: 17,
  lineHeight: '22px',
  fontWeight: 600,
  letterSpacing: 0,
});

export const journalDatePicker = style({
  backgroundColor: 'transparent',
});

globalStyle(`${container} *`, {
  letterSpacing: '0',
});

globalStyle(`${container} [class*="journal"]`, {
  color: 'var(--affine-text-primary-color)',
});

globalStyle(`${container} [class*="placeholder"]`, {
  background: 'var(--affine-background-secondary-color)',
  borderColor: 'transparent',
  color: 'var(--affine-text-primary-color)',
});

globalStyle(`${container} [data-testid="confirm-create-journal-button"]`, {
  backgroundColor: 'var(--nota-accent)',
  color: cssVarV2('button/pureWhiteText'),
  borderColor: 'transparent',
});
