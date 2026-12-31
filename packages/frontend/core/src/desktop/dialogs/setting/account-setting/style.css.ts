import { cssVar } from '@toeverything/theme';
import { globalStyle, style } from '@vanilla-extract/css';

export const profile = style({
  display: 'flex',
  alignItems: 'center',
  gap: 14,
  paddingBottom: 18,
  marginBottom: 18,
  borderBottom: `1px solid ${cssVar('borderColor')}`,
});

export const identity = style({
  display: 'grid',
  minWidth: 0,
  gap: 3,
  overflowWrap: 'anywhere',
  fontSize: cssVar('fontSm'),
  color: cssVar('textSecondaryColor'),
});

globalStyle(`${identity} strong`, {
  color: cssVar('textPrimaryColor'),
  fontSize: cssVar('fontBase'),
});

export const connection = style({
  flexWrap: 'wrap',
  overflowWrap: 'anywhere',
});

export const controls = style({ containerType: 'inline-size' });

globalStyle(`${controls} .two-col`, {
  '@container': {
    '(max-width: 480px)': {
      flexDirection: 'column',
      alignItems: 'flex-start',
      gap: 10,
    },
  },
});

globalStyle(`${controls} .two-col .right-col`, {
  '@container': {
    '(max-width: 480px)': {
      paddingLeft: 0,
      maxWidth: '100%',
    },
  },
});
