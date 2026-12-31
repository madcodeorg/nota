import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getBuildConfig } from '@nota-tools/utils/build-config';
import { Path, ProjectRoot } from '@nota-tools/utils/path';
import { Package } from '@nota-tools/utils/workspace';
import rspack, {
  type Compiler,
  type Configuration as RspackConfiguration,
} from '@rspack/core';
import { VanillaExtractPlugin } from '@vanilla-extract/webpack-plugin';
import cssnano from 'cssnano';
import { compact, merge } from 'lodash-es';

import { mobileFonts } from '../postcss/mobile-fonts.js';
import { queuedashScopePostcssPlugin } from '../postcss/queuedash-scope.js';
import { productionCacheGroups } from '../rspack-shared/cache-group.js';
import {
  type CreateHTMLPluginConfig,
  createHTMLPlugins,
} from '../rspack-shared/html-plugin.js';

const require = createRequire(import.meta.url);

/**
 * Production source maps. Packaged Electron and Capacitor native mobile apps
 * do not ship `*.map` debugging artifacts, so generating them only slows the
 * build and bloats the APK/IPA/CI artifacts. Keep them for web builds, or opt
 * in with `NOTA_SOURCEMAP=true`.
 */
function productionDevtool(buildConfig: {
  isElectron: boolean;
  isNative: boolean;
}) {
  if (process.env.NOTA_SOURCEMAP === 'true') return 'source-map' as const;
  if (process.env.NOTA_SOURCEMAP === 'false') return false as const;
  return buildConfig.isElectron || buildConfig.isNative
    ? (false as const)
    : ('source-map' as const);
}

function cacheEnabled() {
  return process.env.RSPACK_CACHE !== 'false';
}

/**
 * Persistent (on-disk) module cache for rspack. Repeated dev starts and CI
 * builds reuse unchanged modules instead of recompiling the whole graph.
 * Set `RSPACK_CACHE=false` to opt out. The cache lives in
 * `node_modules/.cache/rspack` so CI can persist it with actions/cache.
 */
function hashDir(dir: string, hash: ReturnType<typeof createHash>) {
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((x, y) =>
    x.name.localeCompare(y.name)
  )) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      hashDir(full, hash);
    } else {
      hash.update(entry.name).update(readFileSync(full));
    }
  }
}

function persistentCache(
  name: string,
  buildConfig: object
): NonNullable<RspackConfiguration['experiments']>['cache'] {
  if (!cacheEnabled()) {
    return false;
  }

  // The bundler config sources (this file, shared helpers, postcss plugins),
  // DefinePlugin values and env-driven options are not part of the module
  // identity, so fold them into the cache version. Listing the .ts files as
  // `buildDependencies` would make rspack try to resolve their `.js` imports.
  const hash = createHash('sha1').update(
    JSON.stringify({
      name,
      buildConfig,
      nodeEnv: process.env.NODE_ENV,
      buildType: process.env.BUILD_TYPE,
      sourcemap: process.env.NOTA_SOURCEMAP,
    })
  );
  const cliSrc = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  for (const dir of ['rspack', 'rspack-shared', 'postcss']) {
    hashDir(path.join(cliSrc, dir), hash);
  }

  return {
    type: 'persistent',
    version: hash.digest('hex').slice(0, 12),
    buildDependencies: [
      ProjectRoot.join('yarn.lock').value,
      ProjectRoot.join('package.json').value,
    ],
    storage: {
      type: 'filesystem',
      directory: ProjectRoot.join('node_modules', '.cache', 'rspack').value,
    },
  };
}

const IN_CI = !!process.env.CI;
const SHOW_PROGRESS = !IN_CI && !!process.stdout.isTTY;
const availableChannels = ['canary', 'beta', 'stable', 'internal'];
function getBuildConfigFromEnv(pkg: Package) {
  const channel = process.env.BUILD_TYPE ?? 'canary';
  const dev = process.env.NODE_ENV === 'development';
  if (!availableChannels.includes(channel)) {
    throw new Error(
      `BUILD_TYPE must be one of ${availableChannels.join(', ')}, received [${channel}]`
    );
  }

  return getBuildConfig(pkg, {
    // @ts-expect-error checked
    channel,
    mode: dev ? 'development' : 'production',
  });
}

export function createHTMLTargetConfig(
  pkg: Package,
  entry: string | Record<string, string>,
  htmlConfig: Partial<CreateHTMLPluginConfig> = {},
  deps?: string[]
): RspackConfiguration {
  entry = typeof entry === 'string' ? { index: entry } : entry;

  htmlConfig = merge(
    {},
    {
      filename: 'index.html',
      additionalEntryForSelfhost: true,
      injectGlobalErrorHandler: true,
      emitAssetsManifest: true,
    },
    htmlConfig
  );

  const buildConfig = getBuildConfigFromEnv(pkg);
  const useModernFonts = buildConfig.isMobileEdition || buildConfig.isElectron;

  console.log(
    `Building [${pkg.name}] for [${buildConfig.appBuildType}] channel in [${buildConfig.debug ? 'development' : 'production'}] mode.`
  );
  console.log(
    `Entry points: ${Object.entries(entry)
      .map(([name, path]) => `${name}: ${path}`)
      .join(', ')}`
  );
  console.log(`Output path: ${pkg.distPath.value}`);
  console.log(`Config: ${JSON.stringify(buildConfig, null, 2)}`);

  const config: RspackConfiguration = {
    //#region basic bundler config
    name: entry['index'],
    dependencies: deps,
    context: ProjectRoot.value,
    cache: cacheEnabled(),
    experiments: {
      topLevelAwait: true,
      outputModule: false,
      asyncWebAssembly: true,
      cache: persistentCache(entry['index'] ?? 'app', buildConfig),
    },
    entry,
    output: {
      environment: { module: true, dynamicImport: true },
      filename: buildConfig.debug
        ? 'js/[name].js'
        : 'js/[name].[contenthash:8].js',
      assetModuleFilename: buildConfig.debug
        ? '[name].[contenthash:8][ext]'
        : 'assets/[name].[contenthash:8][ext][query]',
      path: pkg.distPath.value,
      clean: false,
      globalObject: 'globalThis',
      // NOTE: always keep it '/'
      publicPath: '/',
    },
    target: ['web', 'es2022'],
    mode: buildConfig.debug ? 'development' : 'production',
    devtool: buildConfig.debug
      ? 'cheap-module-source-map'
      : productionDevtool(buildConfig),
    resolve: {
      symlinks: true,
      extensionAlias: {
        '.js': ['.js', '.tsx', '.ts'],
        '.mjs': ['.mjs', '.mts'],
      },
      extensions: ['.js', '.ts', '.tsx'],
      alias: {
        yjs: ProjectRoot.join('node_modules', 'yjs').value,
        lit: ProjectRoot.join('node_modules', 'lit').value,
        '@preact/signals-core': ProjectRoot.join(
          'node_modules',
          '@preact',
          'signals-core'
        ).value,
        ...(buildConfig.isMobileEdition
          ? (() => {
              const mobileStub = ProjectRoot.join(
                'packages',
                'frontend',
                'core',
                'src',
                'blocksuite',
                'mobile-disabled-stubs.ts'
              ).value;
              return {
                '@nota/core/blocksuite/ai/effects/editor$': mobileStub,
                '@nota/core/blocksuite/block-suite-editor/register-templates$':
                  mobileStub,
                '@nota/core/blocksuite/view-extensions/ai$': mobileStub,
                '@nota/core/blocksuite/view-extensions/electron$': mobileStub,
              };
            })()
          : {}),
      },
    },
    //#endregion

    //#region module config
    module: {
      parser: {
        javascript: {
          // Do not mock Node.js globals
          node: false,
          requireJs: false,
          import: true,
          // Treat as missing export as error
          strictExportPresence: true,
        },
      },
      //#region rules
      rules: [
        { test: /\.m?js?$/, resolve: { fullySpecified: false } },
        ...(buildConfig.debug || productionDevtool(buildConfig)
          ? [
              {
                test: /\.js$/,
                enforce: 'pre' as const,
                include: /@blocksuite/,
                use: ['source-map-loader'],
              },
            ]
          : []),
        {
          oneOf: [
            {
              test: /\.ts$/,
              exclude: /node_modules/,
              loader: 'swc-loader',
              options: {
                // https://swc.rs/docs/configuring-swc/
                jsc: {
                  preserveAllComments: buildConfig.debug,
                  parser: {
                    syntax: 'typescript',
                    dynamicImport: true,
                    topLevelAwait: false,
                    tsx: false,
                    decorators: true,
                  },
                  target: 'es2022',
                  externalHelpers: false,
                  transform: {
                    useDefineForClassFields: false,
                    decoratorVersion: '2022-03',
                  },
                },
                sourceMaps: true,
                inlineSourcesContent: buildConfig.debug,
              },
            },
            {
              test: /\.tsx$/,
              exclude: /node_modules/,
              loader: 'swc-loader',
              options: {
                // https://swc.rs/docs/configuring-swc/
                jsc: {
                  preserveAllComments: buildConfig.debug,
                  parser: {
                    syntax: 'typescript',
                    dynamicImport: true,
                    topLevelAwait: false,
                    tsx: true,
                    decorators: true,
                  },
                  target: 'es2022',
                  externalHelpers: false,
                  transform: {
                    react: { runtime: 'automatic' },
                    useDefineForClassFields: false,
                    decoratorVersion: '2022-03',
                  },
                },
                sourceMaps: true,
                inlineSourcesContent: buildConfig.debug,
              },
            },
            {
              test: /\.(png|jpg|gif|svg|webp|mp4|zip)$/,
              type: 'asset/resource',
            },
            // CopyRspackPlugin already ships these at /fonts for BlockSuite.
            ...(useModernFonts
              ? [
                  {
                    test: /\.woff2$/,
                    include: new Package('@nota/core').join('public/fonts')
                      .value,
                    type: 'asset/resource',
                    generator: { filename: 'fonts/[name][ext]', emit: false },
                  },
                ]
              : []),
            { test: /\.(ttf|eot|woff|woff2)$/, type: 'asset/resource' },
            { test: /\.txt$/, type: 'asset/source' },
            { test: /\.inline\.svg$/, type: 'asset/inline' },
            {
              test: /\.css$/,
              use: [
                buildConfig.debug
                  ? 'style-loader'
                  : rspack.CssExtractRspackPlugin.loader,
                {
                  loader: 'css-loader',
                  options: {
                    url: true,
                    sourceMap: false,
                    modules: false,
                    import: true,
                    importLoaders: 1,
                  },
                },
                {
                  loader: 'postcss-loader',
                  options: {
                    postcssOptions: {
                      plugins: pkg.join('tailwind.config.js').exists()
                        ? [
                            [
                              '@tailwindcss/postcss',
                              require(pkg.join('tailwind.config.js').value),
                            ],
                            ['autoprefixer'],
                            ...(buildConfig.isAdmin
                              ? [queuedashScopePostcssPlugin()]
                              : []),
                          ]
                        : [
                            ...(useModernFonts ? [mobileFonts] : []),
                            cssnano({
                              preset: ['default', { convertValues: false }],
                            }),
                          ],
                    },
                  },
                },
              ],
            },
          ],
        },
      ],
      //#endregion
    },
    //#endregion

    //#region plugins
    plugins: compact([
      SHOW_PROGRESS && new rspack.ProgressPlugin(),
      ...createHTMLPlugins(buildConfig, htmlConfig),
      buildConfig.mobileUpdateFeedUrl && {
        apply(compiler: Compiler) {
          compiler.hooks.thisCompilation.tap(
            'NotaMobileUpdates',
            compilation => {
              compilation.hooks.processAssets.tap('NotaMobileUpdates', () => {
                const stamp = {
                  schema: 1,
                  platform: buildConfig.distribution,
                  channel: buildConfig.mobileUpdateChannel,
                  appId: buildConfig.mobileUpdateAppId,
                  nativeBuild: buildConfig.mobileUpdateNativeBuild,
                  sequence: buildConfig.mobileUpdateSequence,
                  publicKey: buildConfig.mobileUpdatePublicKey,
                  feedUrl: buildConfig.mobileUpdateFeedUrl,
                };
                compilation.emitAsset(
                  'nota-mobile-update.json',
                  new rspack.sources.RawSource(JSON.stringify(stamp))
                );
              });
            }
          );
        },
      },
      new rspack.DefinePlugin({
        'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV),
        ...Object.entries(buildConfig).reduce(
          (def, [k, v]) => {
            def[`BUILD_CONFIG.${k}`] = JSON.stringify(v);
            return def;
          },
          {} as Record<string, string>
        ),
      }),
      !buildConfig.debug &&
        // todo: support multiple entry points
        new rspack.CssExtractRspackPlugin({
          filename: `[name].[contenthash:8].css`,
          ignoreOrder: true,
        }),
      new VanillaExtractPlugin(),
      !buildConfig.isAdmin &&
        new rspack.CopyRspackPlugin({
          patterns: [
            {
              // copy the shared public assets into dist
              from: new Package('@nota/core').join('public').value,
              ...(buildConfig.isNative || buildConfig.isElectron
                ? {
                    globOptions: {
                      ignore: [
                        '**/static/templates/**',
                        '**/imgs/screenshot*.png',
                      ],
                    },
                  }
                : {}),
            },
          ],
        }),
      // sourcemap url like # sourceMappingURL=76-6370cd185962bc89.js.map wont load in electron
      // this is because the default file:// protocol will be ignored by Chromium
      // so we need to replace the sourceMappingURL to assets:// protocol
      // for example:
      // replace # sourceMappingURL=76-6370cd185962bc89.js.map
      // to      # sourceMappingURL=assets://./{dir}/76-6370cd185962bc89.js.map
      buildConfig.isElectron &&
        (buildConfig.debug || productionDevtool(buildConfig)) &&
        new rspack.SourceMapDevToolPlugin({
          append: (pathData: { filename?: string }) => {
            return `\n//# sourceMappingURL=assets://./${pathData.filename ?? ''}.map`;
          },
          filename: '[file].map',
        }),
    ]),
    //#endregion

    stats: { errorDetails: true },

    //#region optimization
    optimization: {
      minimize: !buildConfig.debug,
      minimizer: [
        new rspack.SwcJsMinimizerRspackPlugin({
          extractComments: true,
          minimizerOptions: {
            ecma: 2020,
            compress: { unused: true },
            mangle: { keep_classnames: true },
          },
        }),
      ],
      removeEmptyChunks: true,
      providedExports: true,
      usedExports: true,
      sideEffects: true,
      removeAvailableModules: true,
      runtimeChunk: { name: 'runtime' },
      splitChunks: {
        chunks: 'all',
        minSize: 30_000,
        minChunks: 1,
        maxInitialRequests: 25,
        maxAsyncRequests: 30,
        cacheGroups: {
          ...productionCacheGroups,
          // Keep initial shared node_modules scoped to modules actually shared
          // across entries, instead of forcing a single monolithic vendor chunk
          // onto lightweight entries like shell.html and background-worker.html.
          vendor: {
            ...productionCacheGroups.vendor,
            chunks: 'initial',
          },
        },
      },
    },
    //#endregion
  };

  if (buildConfig.debug && !IN_CI) {
    config.optimization = {
      ...config.optimization,
      minimize: false,
      runtimeChunk: false,
      splitChunks: {
        maxInitialRequests: Infinity,
        chunks: 'all',
        cacheGroups: {
          defaultVendors: {
            test: `[\\/]node_modules[\\/](?!.*vanilla-extract)`,
            priority: -10,
            reuseExistingChunk: true,
          },
          default: { minChunks: 2, priority: -20, reuseExistingChunk: true },
          styles: {
            name: 'styles',
            type: 'css/mini-extract',
            chunks: 'all',
            enforce: true,
          },
        },
      },
    };
  }

  return config;
}

export function createWorkerTargetConfig(
  pkg: Package,
  entry: string
): Omit<RspackConfiguration, 'name'> & { name: string } {
  const workerName = path.basename(entry).replace(/\.worker\.ts$/, '');
  const buildConfig = getBuildConfigFromEnv(pkg);

  return {
    name: entry,
    context: ProjectRoot.value,
    cache: cacheEnabled(),
    experiments: {
      topLevelAwait: true,
      outputModule: false,
      asyncWebAssembly: true,
      cache: persistentCache(entry, buildConfig),
    },
    entry: { [workerName]: entry },
    output: {
      filename: `js/${workerName}-${buildConfig.appVersion}.worker.js`,
      path: pkg.distPath.value,
      clean: false,
      globalObject: 'globalThis',
      // NOTE: always keep it '/'
      publicPath: '/',
    },
    target: ['webworker', 'es2022'],
    mode: buildConfig.debug ? 'development' : 'production',
    devtool: buildConfig.debug
      ? 'cheap-module-source-map'
      : productionDevtool(buildConfig),
    resolve: {
      symlinks: true,
      extensionAlias: { '.js': ['.js', '.ts'], '.mjs': ['.mjs', '.mts'] },
      extensions: ['.js', '.ts'],
      alias: { yjs: ProjectRoot.join('node_modules', 'yjs').value },
    },

    module: {
      parser: {
        javascript: {
          // Do not mock Node.js globals
          node: false,
          requireJs: false,
          import: true,
          // Treat as missing export as error
          strictExportPresence: true,
        },
      },
      rules: [
        { test: /\.m?js?$/, resolve: { fullySpecified: false } },
        ...(buildConfig.debug || productionDevtool(buildConfig)
          ? [
              {
                test: /\.js$/,
                enforce: 'pre' as const,
                include: /@blocksuite/,
                use: ['source-map-loader'],
              },
            ]
          : []),
        {
          oneOf: [
            {
              test: /\.ts$/,
              exclude: /node_modules/,
              loader: 'swc-loader',
              options: {
                // https://swc.rs/docs/configuring-swc/
                jsc: {
                  preserveAllComments: buildConfig.debug,
                  parser: {
                    syntax: 'typescript',
                    dynamicImport: true,
                    topLevelAwait: false,
                    tsx: false,
                    decorators: true,
                  },
                  target: 'es2022',
                  externalHelpers: false,
                  transform: {
                    useDefineForClassFields: false,
                    decoratorVersion: '2022-03',
                  },
                },
                sourceMaps: true,
                inlineSourcesContent: buildConfig.debug,
              },
            },
          ],
        },
      ],
    },
    plugins: compact([
      new rspack.DefinePlugin(
        Object.entries(buildConfig).reduce(
          (def, [k, v]) => {
            def[`BUILD_CONFIG.${k}`] = JSON.stringify(v);
            return def;
          },
          {} as Record<string, string>
        )
      ),
      new rspack.optimize.LimitChunkCountPlugin({ maxChunks: 1 }),
    ]),
    stats: { errorDetails: true },
    optimization: {
      minimize: !buildConfig.debug,
      minimizer: [
        new rspack.SwcJsMinimizerRspackPlugin({
          extractComments: true,
          minimizerOptions: {
            ecma: 2020,
            compress: { unused: true },
            mangle: { keep_classnames: true },
          },
        }),
      ],
      removeEmptyChunks: true,
      providedExports: true,
      usedExports: true,
      sideEffects: true,
      removeAvailableModules: true,
      runtimeChunk: false,
      splitChunks: false,
    },
    performance: { hints: false },
  };
}

export function createNodeTargetConfig(
  pkg: Package,
  entry: string,
  options: {
    outputFilename?: string;
    decoratorVersion?: 'legacy' | '2022-03';
    libraryType?: 'module' | 'commonjs2';
    bundleAllDependencies?: boolean;
    forceExternal?: string[];
  } = {}
): Omit<RspackConfiguration, 'name'> & { name: string } {
  const dev = process.env.NODE_ENV === 'development';
  const useLegacyDecorator = options.decoratorVersion !== '2022-03';
  const forceExternal = options.forceExternal ?? [];
  return {
    name: entry,
    context: ProjectRoot.value,
    cache: cacheEnabled(),
    experiments: {
      topLevelAwait: true,
      outputModule: pkg.packageJson.type === 'module',
      asyncWebAssembly: true,
      cache: persistentCache(entry, { dev }),
    },
    entry: { index: entry },
    output: {
      filename: options.outputFilename ?? 'main.js',
      path: pkg.distPath.value,
      clean: true,
      globalObject: 'globalThis',
      ...(options.libraryType
        ? { library: { type: options.libraryType } }
        : {}),
    },
    target: ['node', 'es2022'],
    externals: ((data: any, callback: (err: null, value: boolean) => void) => {
      if (
        data.request &&
        forceExternal.some(
          dep => data.request === dep || data.request.startsWith(`${dep}/`)
        )
      ) {
        callback(null, true);
      } else if (
        data.request &&
        // import ... from 'module'
        /^[a-zA-Z@]/.test(data.request) &&
        !options.bundleAllDependencies &&
        // not workspace deps
        !pkg.deps.some(dep => data.request!.startsWith(dep.name))
      ) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    }) as any,
    externalsPresets: { node: true },
    node: { __dirname: false, __filename: false },
    mode: dev ? 'development' : 'production',
    devtool: 'source-map',
    resolve: {
      symlinks: true,
      extensionAlias: { '.js': ['.js', '.ts'], '.mjs': ['.mjs', '.mts'] },
      extensions: ['.js', '.ts', '.tsx', '.node'],
      alias: { yjs: ProjectRoot.join('node_modules', 'yjs').value },
    },
    module: {
      parser: {
        javascript: { url: false, importMeta: false, createRequire: false },
      },
      rules: [
        {
          test: /\.js$/,
          enforce: 'pre',
          include: /@blocksuite/,
          use: ['source-map-loader'],
        },
        {
          test: /\.node$/,
          loader: Path.dir(import.meta.url).join(
            '../rspack-shared/node-loader.js'
          ).value,
        },
        {
          test: /\.tsx?$/,
          exclude: /node_modules/,
          loader: 'swc-loader',
          options: {
            // https://swc.rs/docs/configuring-swc/
            jsc: {
              preserveAllComments: true,
              parser: {
                syntax: 'typescript',
                dynamicImport: true,
                topLevelAwait: true,
                tsx: true,
                decorators: true,
              },
              target: 'es2022',
              externalHelpers: false,
              transform: {
                ...(useLegacyDecorator
                  ? {
                      legacyDecorator: true,
                      decoratorMetadata: true,
                    }
                  : {
                      useDefineForClassFields: false,
                      decoratorVersion: '2022-03',
                    }),
                react: { runtime: 'automatic' },
              },
            },
            sourceMaps: true,
            inlineSourcesContent: true,
          },
        },
      ],
    },
    plugins: compact([
      new rspack.optimize.LimitChunkCountPlugin({ maxChunks: 1 }),
      new rspack.IgnorePlugin({
        checkResource(resource) {
          const lazyImports = [
            '@nestjs/microservices',
            '@nestjs/websockets/socket-module',
            '@apollo/subgraph',
            '@apollo/gateway',
            '@as-integrations/fastify',
            'ts-morph',
            'class-validator',
            'class-transformer',
          ];
          return lazyImports.some(lazyImport =>
            resource.startsWith(lazyImport)
          );
        },
      }),
      new rspack.DefinePlugin({
        'process.env.NODE_ENV': '"production"',
      }),
    ]),
    stats: { errorDetails: true },
    optimization: {
      nodeEnv: false,
      minimize: !dev,
      minimizer: [
        new rspack.SwcJsMinimizerRspackPlugin({
          extractComments: true,
          minimizerOptions: {
            ecma: 2020,
            compress: { unused: true },
            mangle: { keep_classnames: true },
          },
        }),
      ],
    },
    performance: { hints: false },
    ignoreWarnings: [/^(?!CriticalDependenciesWarning$)/],
  };
}
