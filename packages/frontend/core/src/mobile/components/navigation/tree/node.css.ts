import { cssVar } from '@toeverything/theme';
import { bodyRegular } from '@toeverything/theme/typography';
import { createVar, style } from '@vanilla-extract/css';

export const levelIndent = createVar();

export const itemRoot = style({
  display: 'inline-flex',
  alignItems: 'center',
  textAlign: 'left',
  color: 'inherit',
  width: '100%',
  minHeight: '38px',
  userSelect: 'none',
  cursor: 'pointer',
  fontSize: '14px',
  position: 'relative',
  marginTop: '2px',
  padding: '7px 10px',
  borderRadius: 10,
  gap: 10,
  background: 'transparent',
  border: 'none',
  transition: 'background-color 140ms ease',
  ':hover': {
    background: 'var(--affine-hover-color)',
  },
  ':active': {
    background: 'var(--affine-hover-color)',
  },
  selectors: {
    '&[data-disabled="true"]': {
      cursor: 'default',
      color: cssVar('textSecondaryColor'),
      pointerEvents: 'none',
    },
    '&[data-dragging="true"]': {
      opacity: 0.5,
    },
  },

  ':after': {
    content: '',
    display: 'none',
  },
});

export const collapsedIconContainer = style({
  width: '16px',
  height: '16px',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: '2px',
  transition: 'transform 0.2s',
  color: 'var(--affine-icon-color)',
  fontSize: 16,
  selectors: {
    '&[data-collapsed="true"]': {
      transform: 'rotate(-90deg)',
    },
    '&[data-disabled="true"]': {
      opacity: 0.3,
      pointerEvents: 'none',
    },
  },
});
export const collapsedIcon = style({
  transition: 'transform 0.2s ease-in-out',
  selectors: {
    '&[data-collapsed="true"]': {
      transform: 'rotate(-90deg)',
    },
  },
});

export const itemMain = style({
  display: 'flex',
  alignItems: 'center',
  width: 0,
  flex: 1,
  position: 'relative',
  gap: 10,
});

export const iconContainer = style({
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'center',
  color: 'var(--affine-icon-color)',

  width: 24,
  height: 24,
  fontSize: 18,
  flexShrink: 0,
});

export const itemContent = style([
  bodyRegular,
  {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    alignItems: 'center',
    flex: 1,
    color: 'var(--affine-text-primary-color)',
    letterSpacing: '0',
  },
]);

export const itemRenameAnchor = style({
  pointerEvents: 'none',
  position: 'absolute',
  left: 0,
  top: -10,
  width: 10,
  height: 10,
});

export const contentContainer = style({
  marginTop: 0,
  paddingLeft: levelIndent,
  position: 'relative',
});

export const linkItemRoot = style({
  color: 'inherit',
});

export const collapseContentPlaceholder = style({
  display: 'none',
  selectors: {
    '&:only-child': {
      display: 'initial',
    },
  },
});
