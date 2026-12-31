function testPackageName(regexp: RegExp): (module: any) => boolean {
  return (module: any) =>
    module.nameForCondition && regexp.test(module.nameForCondition());
}

// Heavy on-demand packages that should stay in dedicated lazy chunks so they
// never inflate core/initial chunks, while small async packages coalesce cleanly
// instead of exploding startup into 200+ tiny concurrent chunk fetches.
const HEAVY_ASYNC_VENDOR_RE =
  /[\\/]node_modules[\\/](mermaid|@mermaid-js|pdfmake|@shikijs|cytoscape|katex|mammoth|recharts|lottie-web|@lottiefiles|parse5|jszip|@vanilla-extract)[\\/]/;

// https://hackernoon.com/the-100-correct-way-to-split-your-chunks-with-webpack-f8a9df5b7758
export const productionCacheGroups = {
  i18n: {
    test: /frontend[\\/]i18n[\\/]/,
    name: (module: any) => {
      const name = module.resource.match(/[\\/]([^\\/]+)\.json$/)?.[1];
      if (name && name !== 'en') {
        return `i18n-langs.${name}`;
      }

      return 'i18n';
    },
    priority: 200,
    enforce: true,
  },
  asyncVendor: {
    test: (module: any) => {
      const modulePath =
        module?.nameForCondition?.() || module?.context || module?.resource;
      if (!modulePath || typeof modulePath !== 'string') {
        return false;
      }
      // Keep Shiki's per-language and per-theme dynamic imports as small
      // on-demand chunks instead of collapsing ~200 languages into one 9 MB chunk.
      if (/[\\/]@shikijs[\\/](langs|themes)[\\/]/.test(modulePath)) {
        return false;
      }
      return HEAVY_ASYNC_VENDOR_RE.test(modulePath);
    },
    name(module: any) {
      const modulePath =
        module?.nameForCondition?.() || module?.context || module?.resource;

      if (!modulePath || typeof modulePath !== 'string') {
        return 'app-async';
      }

      const name = modulePath.match(
        /[\\/]node_modules[\\/](.*?)([\\/]|$)/
      )?.[1];
      return name ? `npm-async-${name}` : 'app-async';
    },
    priority: 500,
    chunks: 'async' as const,
  },
  blocksuite: {
    name: `npm-blocksuite`,
    test: testPackageName(/[\\/]node_modules[\\/](@blocksuite)[\\/]/),
    chunks: 'async' as const,
    priority: 200,
    enforce: true,
  },
  react: {
    name: `npm-react`,
    test: testPackageName(
      /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/
    ),
    priority: 200,
    enforce: true,
  },
  jotai: {
    name: `npm-jotai`,
    test: testPackageName(/[\\/]node_modules[\\/](jotai)[\\/]/),
    priority: 200,
    enforce: true,
  },
  rxjs: {
    name: `npm-rxjs`,
    test: testPackageName(/[\\/]node_modules[\\/]rxjs[\\/]/),
    priority: 200,
    enforce: true,
  },
  lodash: {
    name: `npm-lodash`,
    test: testPackageName(/[\\/]node_modules[\\/]lodash[\\/]/),
    priority: 200,
    enforce: true,
  },
  emotion: {
    name: `npm-emotion`,
    test: testPackageName(/[\\/]node_modules[\\/](@emotion)[\\/]/),
    priority: 200,
    enforce: true,
  },
  vendor: {
    test: /[\\/]node_modules[\\/]/,
    minChunks: 2,
    priority: 190,
    reuseExistingChunk: true,
  },
  styles: {
    name: 'styles',
    test: (module: any) =>
      module.nameForCondition &&
      module.nameForCondition()?.endsWith('.css') &&
      !module.type.startsWith('javascript'),
    chunks: 'all' as const,
    minSize: 1,
    minChunks: 1,
    reuseExistingChunk: true,
    priority: 1000,
    enforce: true,
  },
};
