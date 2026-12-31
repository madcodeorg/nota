import { fallbackVar, globalStyle } from '@vanilla-extract/css';

import { globalVars } from './variables.css';

globalStyle(':root', {
  vars: {
    [globalVars.appTabHeight]: '62px',
    [globalVars.appTabSafeArea]: `calc(${globalVars.appTabHeight} + env(safe-area-inset-bottom))`,
  },
  userSelect: 'none',
  WebkitUserSelect: 'none',
  background: 'var(--affine-background-primary-color)',
});

globalStyle('body', {
  height: 'auto',
  minHeight: '100dvh',
  overflowY: 'unset',
  background: 'var(--affine-background-primary-color)',
  color: 'var(--affine-text-primary-color)',
});
globalStyle('body:has(>#app-tabs):not(:has(affine-keyboard-toolbar))', {
  paddingBottom: globalVars.appTabSafeArea,
});
globalStyle('body:has(affine-keyboard-toolbar)', {
  vars: {
    [globalVars.editorKeyboardInset]: `calc(${globalVars.appTabSafeArea} + 46px)`,
  },
});
globalStyle('body:has(affine-keyboard-tool-panel[data-panel-open])', {
  vars: {
    [globalVars.editorKeyboardInset]: `calc(${fallbackVar(globalVars.appKeyboardStaticHeight, '330px')} + 46px)`,
  },
});
globalStyle('body:has(affine-keyboard-tool-panel[data-keyboard-visible])', {
  vars: {
    [globalVars.editorKeyboardInset]: `calc(${fallbackVar(globalVars.appKeyboardHeight, '0px')} + 46px)`,
  },
});
// On tablets the document viewport ends above the toolbar. Only window-scrolled
// editors need to extend the body to make space for it.
globalStyle(
  'body:has(affine-keyboard-toolbar):not(:has([data-keyboard-scroll-container]))',
  { paddingBottom: globalVars.editorKeyboardInset }
);
globalStyle('body:has(>#app-tabs) edgeless-toolbar-widget', {
  bottom: globalVars.appTabSafeArea,
});

globalStyle('html', {
  height: '100dvh',
  overflowY: 'auto',
  background: 'var(--affine-background-primary-color)',
});

globalStyle('a:focus', {
  outline: 'none',
});
globalStyle('button:focus', {
  outline: 'none',
});

globalStyle('body :is(button, a)', {
  WebkitTapHighlightColor: 'transparent',
});
