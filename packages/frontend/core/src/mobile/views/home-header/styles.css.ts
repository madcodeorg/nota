import { style } from '@vanilla-extract/css';

import {
  searchVTName,
  searchVTScope,
} from '../../components/search-input/style.css';

export const stickyTopBar = style({
  position: 'sticky',
  top: 0,
  zIndex: 4,
  width: '100%',
  background:
    'color-mix(in srgb, var(--affine-background-primary-color) 92%, transparent)',
  backdropFilter: 'blur(10px)',
  contain: 'layout style',
  borderBottom: '1px solid transparent',
  transition: 'border-color 160ms ease',
  selectors: {
    '&[data-scrolled="true"]': {
      borderBottomColor: 'var(--affine-border-color)',
    },
  },
});

export const topBarInner = style({
  minHeight: 58,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 4,
  maxWidth: 860,
  margin: '0 auto',
  padding: '6px 10px 6px 20px',
});

export const brandWorkspace = style({
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  minWidth: 0,
  flex: 1,
});

export const workspaceTrigger = style({
  minWidth: 0,
  flexShrink: 1,
  marginLeft: 'auto',
});

export const headerActions = style({
  display: 'inline-flex',
  alignItems: 'center',
  gap: 2,
  flexShrink: 0,
});

export const iconButton = style({
  minWidth: 44,
  minHeight: 44,
  color: 'var(--affine-icon-color)',
  borderRadius: 10,
  transition: 'background-color 160ms ease, color 160ms ease',
  ':active': {
    background: 'var(--affine-hover-color)',
    color: 'var(--nota-accent)',
  },
});

export const subHeader = style({
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  padding: '6px 20px 0',
  maxWidth: 860,
  width: '100%',
  margin: '0 auto',
});

export const search = style({
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  minHeight: 44,
  padding: '0 14px',
  backgroundColor: 'var(--affine-background-secondary-color)',
  border: 0,
  borderRadius: 13,
  color: 'var(--affine-text-secondary-color)',
  fontFamily: 'inherit',
  fontSize: 15,
  letterSpacing: '-0.01em',
  cursor: 'pointer',
  ':focus-visible': {
    outline: '2px solid var(--nota-accent)',
  },
  selectors: {
    [`[data-${searchVTScope}] &`]: {
      viewTransitionName: searchVTName,
    },
  },
});

export const quickActionsGrid = style({
  display: 'grid',
  gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
  gap: 8,
});

export const quickActionCard = style({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  justifyContent: 'center',
  gap: 6,
  padding: '10px 12px',
  borderRadius: 12,
  border: 'none',
  background: 'var(--affine-background-secondary-color)',
  color: 'var(--affine-text-primary-color)',
  fontSize: 13,
  fontWeight: 600,
  lineHeight: '16px',
  cursor: 'pointer',
  textAlign: 'left',
  transition: 'background-color 150ms ease, transform 120ms ease',
  ':active': {
    background: 'var(--affine-hover-color)',
    transform: 'scale(0.98)',
  },
});

export const quickActionPrimary = style({
  background:
    'color-mix(in srgb, var(--nota-accent) 11%, var(--affine-background-secondary-color))',
});

export const quickActionIcon = style({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  fontSize: 18,
  color: 'var(--nota-accent)',
});
