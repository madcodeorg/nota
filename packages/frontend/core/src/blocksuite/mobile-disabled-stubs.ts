import { ViewExtensionProvider } from '@blocksuite/affine/ext-loader';

/**
 * Lightweight no-op replacements aliased by rspack only when
 * `BUILD_CONFIG.isMobileEdition` is true. Mobile uses its own local AI screen
 * (`/ai`) rather than the desktop AFFiNE Copilot / Edgeless template bundles,
 * so aliasing these modules drops Shiki, desktop AI demo zips, and edgeless
 * template JSON from mobile/Android/iOS builds without altering desktop/web.
 */
export function registerAIEditorEffects() {}

export function registerTemplates() {}

export class AIViewExtension extends ViewExtensionProvider {
  override name = 'affine-ai-view-extension';
}

export class ElectronViewExtension extends ViewExtensionProvider {
  override name = 'electron-view-extensions';
}
