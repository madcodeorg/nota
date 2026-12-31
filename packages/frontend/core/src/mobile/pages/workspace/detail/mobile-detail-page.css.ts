import { cssVar } from '@toeverything/theme';
import { bodyEmphasized } from '@toeverything/theme/typography';
import { fallbackVar, globalStyle, style } from '@vanilla-extract/css';

import { globalVars } from '../../../styles/variables.css';

export const root = style({
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
  minHeight: '100dvh',
  display: 'flex',
  flexDirection: 'column',
  selectors: {
    '&:has([data-keyboard-scroll-container])': {
      height: `calc(100dvh - ${fallbackVar(globalVars.editorKeyboardInset, '0px')})`,
      minHeight: 0,
    },
  },
});

export const header = style({
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
  borderBottom: '1px solid var(--affine-border-color)',
  position: 'fixed',
  top: 0,
  zIndex: 10,
});

export const headerTablet = style({
  position: 'sticky',
  top: 0,
});

export const noteSafeArea = style({
  position: 'sticky',
  top: 0,
  zIndex: 10,
  flexShrink: 0,
  backgroundColor: 'var(--affine-background-primary-color)',
});

export const headerContent = style({
  maxWidth: `calc(100% - 200px)`,
});
export const headerTitle = style([
  bodyEmphasized,
  {
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',

    opacity: 0,
    transition: 'opacity 0.23s ease',
    color: 'var(--affine-text-primary-color)',
    selectors: {
      '&[data-show="true"]': {
        opacity: 1,
      },
    },
  },
]);

export const mainContainer = style({
  containerType: 'inline-size',
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  overflow: 'hidden',
  borderTop: `0.5px solid transparent`,
  transition: 'border-color 0.2s',
  selectors: {
    '&[data-dynamic-top-border="false"]': {
      borderColor: cssVar('borderColor'),
    },
    '&[data-has-scroll-top="true"]': {
      borderColor: cssVar('borderColor'),
    },
  },
});

export const editorContainer = style({
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  flex: 1,
  zIndex: 0,
});
// brings styles of .affine-page-viewport from blocksuite
export const affineDocViewport = style({
  display: 'flex',
  flexDirection: 'column',
  containerName: 'viewport',
  containerType: 'inline-size',
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
  selectors: {
    '&[data-keyboard-scroll-container]': {
      minHeight: 0,
      overflowY: 'auto',
      overscrollBehaviorY: 'contain',
    },
    '&[data-mode="edgeless"]': {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
    },
  },
});

export const errorBoundary = style({
  flex: 1,
});

export const scrollbar = style({
  marginRight: '4px',
});

globalStyle('.doc-title-container', {
  fontSize: cssVar('fontH1'),
  '@container': {
    [`viewport (width <= 640px)`]: {
      padding: '10px 16px',
      lineHeight: '38px',
    },
  },
});

globalStyle('[data-peek-view-wrapper] .doc-title-container', {
  fontSize: cssVar('fontH6'),
});

globalStyle('.affine-page-root-block-container', {
  '@container': {
    [`viewport (width <= 640px)`]: {
      paddingLeft: 16,
      paddingRight: 16,
    },
  },
});

export const journalIconButton = style({
  position: 'absolute',
  zIndex: 1,
  top: 16,
  right: 12,
  display: 'flex',
});

export const journalDatePicker = style({
  background: 'var(--affine-background-primary-color)',
});

globalStyle(`${affineDocViewport} .affine-page-root-block-container`, {
  color: 'var(--affine-text-primary-color)',
});

globalStyle(`${affineDocViewport} .affine-paragraph`, {
  color: 'var(--affine-text-primary-color)',
});

globalStyle(`${affineDocViewport} .affine-divider`, {
  borderColor: 'var(--affine-divider-color)',
});

globalStyle(`${affineDocViewport} :is(affine-database, affine-data-view)`, {
  backgroundColor: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
});

export const notFoundState = style({
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  padding: '64px 24px',
  textAlign: 'center',
});

export const notFoundTitle = style({
  fontSize: 18,
  fontWeight: 600,
  color: 'var(--affine-text-primary-color)',
});

export const notFoundDescription = style({
  fontSize: 14,
  lineHeight: '20px',
  color: 'var(--affine-text-secondary-color)',
  marginBottom: 6,
});
