import type { Plugin } from 'postcss';

// All supported mobile browsers and WebViews render WOFF2. Drop KaTeX's
// legacy sources before css-loader turns each fallback into a shipped asset.
export const mobileFonts: Plugin = {
  postcssPlugin: 'nota-mobile-fonts',
  Declaration: {
    src(declaration) {
      const first = declaration.value.split(',', 1)[0];
      if (/KaTeX_[^()]+\.woff2\)\s*format\(["']?woff2["']?\)$/.test(first)) {
        declaration.value = first;
      }
    },
  },
};
