import { appendParagraphCommand } from '@blocksuite/affine/blocks/paragraph';
import type { DocTitle } from '@blocksuite/affine/fragments/doc-title';
import { IS_LINUX } from '@blocksuite/affine/global/env';
import type { DocMode, RootBlockModel } from '@blocksuite/affine/model';
import { focusBlockEnd } from '@blocksuite/affine/shared/commands';
import { getLastNoteBlock } from '@blocksuite/affine/shared/utils';
import type { BlockStdScope, EditorHost } from '@blocksuite/affine/std';
import type { Store } from '@blocksuite/affine/store';
import { EditorLoading } from '@nota/component/page-detail-skeleton';
import type { EdgelessEditor, PageEditor } from '@nota/core/blocksuite/editors';
import {
  EditorSettingService,
  fontStyleOptions,
} from '@nota/core/modules/editor-setting';
import { FeatureFlagService } from '@nota/core/modules/feature-flag';
import { WorkspaceService } from '@nota/core/modules/workspace';
import type { PageFontStyle } from '@nota/core/utils/page-cover';
import { useLiveData, useService } from '@nota/infra';
import track from '@nota/track';
import { Slot } from '@radix-ui/react-slot';
import { cssVar } from '@toeverything/theme';
import clsx from 'clsx';
import type { CSSProperties, HTMLAttributes } from 'react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import type { DefaultOpenProperty } from '../../components/properties';
import { BlocksuiteDocEditor, BlocksuiteEdgelessEditor } from './lit-adaper';
import * as styles from './styles.css';

export interface AffineEditorContainer extends HTMLElement {
  page: Store;
  doc: Store;
  docTitle: DocTitle;
  host?: EditorHost;
  model: RootBlockModel | null;
  updateComplete: Promise<boolean>;
  mode: DocMode;
  origin: HTMLDivElement;
  std: BlockStdScope;
}

export interface EditorProps extends HTMLAttributes<HTMLDivElement> {
  active?: boolean;
  page: Store;
  mode: DocMode;
  shared?: boolean;
  readonly?: boolean;
  fontStyleOverride?: PageFontStyle;
  defaultOpenProperty?: DefaultOpenProperty;
  // on Editor ready
  onEditorReady?: (editor: AffineEditorContainer) => (() => void) | void;
}

const BlockSuiteEditorImpl = ({
  active = true,
  mode,
  page,
  className,
  shared,
  readonly,
  fontStyleOverride: _fontStyleOverride,
  style,
  onEditorReady,
  defaultOpenProperty,
  ...props
}: EditorProps) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const docRef = useRef<PageEditor>(null);
  const docTitleRef = useRef<DocTitle>(null);
  const edgelessRef = useRef<EdgelessEditor>(null);
  const featureFlags = useService(FeatureFlagService).flags;
  const enableEditorRTL = useLiveData(featureFlags.enable_editor_rtl.$);
  const editorSetting = useService(EditorSettingService).editorSetting;

  const { enableMiddleClickPaste } = useLiveData(
    useMemo(
      () =>
        editorSetting.settings$.selector(s => ({
          enableMiddleClickPaste: s.enableMiddleClickPaste,
        })),
      [editorSetting]
    )
  );

  /**
   * mimic an AffineEditorContainer using proxy
   */
  const affineEditorContainerProxy = useMemo(() => {
    const api = {
      get page() {
        return page;
      },
      get doc() {
        return page;
      },
      get docTitle() {
        return docTitleRef.current;
      },
      get host() {
        return (
          (mode === 'page'
            ? docRef.current?.host
            : edgelessRef.current?.host) ?? null
        );
      },
      get model() {
        return page.root as any;
      },
      get updateComplete() {
        return mode === 'page'
          ? docRef.current?.updateComplete
          : edgelessRef.current?.updateComplete;
      },
      get mode() {
        return mode;
      },
      get origin() {
        return rootRef.current;
      },
      get std() {
        return mode === 'page' ? docRef.current?.std : edgelessRef.current?.std;
      },
    };

    const proxy = new Proxy(api, {
      has(_, prop) {
        return (
          Reflect.has(api, prop) ||
          (rootRef.current ? Reflect.has(rootRef.current, prop) : false)
        );
      },
      get(_, prop) {
        if (Reflect.has(api, prop)) {
          return api[prop as keyof typeof api];
        }
        if (rootRef.current && Reflect.has(rootRef.current, prop)) {
          const maybeFn = Reflect.get(rootRef.current, prop);
          if (typeof maybeFn === 'function') {
            return maybeFn.bind(rootRef.current);
          } else {
            return maybeFn;
          }
        }
        return undefined;
      },
    }) as AffineEditorContainer;

    return proxy;
  }, [mode, page]);

  const handleClickPageModeBlank = useCallback(() => {
    if (shared || readonly || page.readonly) return;
    const std = affineEditorContainerProxy.host?.std;
    if (!std) {
      return;
    }
    const note = getLastNoteBlock(page);
    if (note) {
      const lastBlock = note.lastChild();
      if (
        lastBlock &&
        lastBlock.flavour === 'affine:paragraph' &&
        lastBlock.text?.length === 0
      ) {
        const focusBlock = std.view.getBlock(lastBlock.id) ?? undefined;
        std.command.exec(focusBlockEnd, {
          focusBlock,
          force: true,
        });
        return;
      }
    }

    std.command.exec(appendParagraphCommand);
  }, [affineEditorContainerProxy.host?.std, page, readonly, shared]);

  useEffect(() => {
    const editorContainer = rootRef.current;
    if (editorContainer) {
      const handleMiddleClick = (e: MouseEvent) => {
        if (
          e.target instanceof HTMLElement &&
          (e.target.closest('affine-reference') ||
            e.target.closest('affine-link'))
        ) {
          return;
        }
        if (!enableMiddleClickPaste && IS_LINUX && e.button === 1) {
          e.preventDefault();
        }
      };
      editorContainer.addEventListener('pointerup', handleMiddleClick, {
        capture: true,
      });
      editorContainer.addEventListener('auxclick', handleMiddleClick, {
        capture: true,
      });
      return () => {
        editorContainer?.removeEventListener('pointerup', handleMiddleClick, {
          capture: true,
        });
        editorContainer?.removeEventListener('auxclick', handleMiddleClick, {
          capture: true,
        });
      };
    }
    return;
  }, [enableMiddleClickPaste]);

  useLayoutEffect(() => {
    const editor = affineEditorContainerProxy;
    const dispatcher = editor.std?.event;
    if (!active) {
      if (dispatcher) dispatcher.active = false;
      return;
    }
    globalThis.currentEditor = editor;
    return () => {
      if (dispatcher) dispatcher.active = false;
      if (globalThis.currentEditor === editor) {
        globalThis.currentEditor = undefined;
      }
    };
  }, [active, affineEditorContainerProxy]);

  useLayoutEffect(() => {
    if (!onEditorReady) return;
    const editor = affineEditorContainerProxy;
    let canceled = false;
    let dispose: (() => void) | void;

    editor.updateComplete
      .then(() => {
        if (!canceled && editor.isConnected) dispose = onEditorReady(editor);
      })
      .catch(error => {
        console.error('Error updating editor', error);
      });

    return () => {
      canceled = true;
      dispose?.();
    };
  }, [affineEditorContainerProxy, onEditorReady]);

  return (
    <div
      {...props}
      data-testid={`editor-${page.id}`}
      dir={enableEditorRTL ? 'rtl' : 'ltr'}
      className={clsx(
        `editor-wrapper ${mode}-mode`,
        styles.docEditorRoot,
        className
      )}
      style={style}
      data-affine-editor-container
      ref={rootRef}
    >
      {mode === 'page' ? (
        <BlocksuiteDocEditor
          shared={shared}
          page={page}
          ref={docRef}
          readonly={readonly}
          titleRef={docTitleRef}
          onClickBlank={handleClickPageModeBlank}
          defaultOpenProperty={defaultOpenProperty}
        />
      ) : (
        <BlocksuiteEdgelessEditor
          active={active}
          shared={shared}
          page={page}
          ref={edgelessRef}
        />
      )}
    </div>
  );
};

let edgelessTemplatesRegistered = false;

export const BlockSuiteEditor = (props: EditorProps) => {
  const [isLoading, setIsLoading] = useState(() => !props.page.root);
  const [longerLoading, setLongerLoading] = useState(false);

  // Load edgeless templates & stickers lazily only when entering edgeless mode.
  useEffect(() => {
    if (props.mode !== 'edgeless' || edgelessTemplatesRegistered) {
      return;
    }
    edgelessTemplatesRegistered = true;
    void import('@nota/core/blocksuite/block-suite-editor/register-templates')
      .then(({ registerTemplates }) => {
        registerTemplates();
      })
      .catch(error => {
        edgelessTemplatesRegistered = false;
        console.error('Failed to register edgeless templates', error);
      });
  }, [props.mode]);
  // eslint-disable-next-line react-hooks/purity
  const [loadStartTime] = useState(Date.now());
  const workspaceService = useService(WorkspaceService);

  const editorSetting = useService(EditorSettingService).editorSetting;
  const settings = useLiveData(
    useMemo(
      () =>
        editorSetting.settings$.selector(s => ({
          fontFamily: s.fontFamily,
          customFontFamily: s.customFontFamily,
          fullWidthLayout: s.fullWidthLayout,
        })),
      [editorSetting]
    )
  );
  const fontFamily = useMemo(() => {
    const activeFontKey =
      props.fontStyleOverride && props.fontStyleOverride !== 'default'
        ? props.fontStyleOverride
        : settings.fontFamily;
    const fontStyle = fontStyleOptions.find(
      option => option.key === activeFontKey
    );
    if (!fontStyle) {
      return cssVar('fontSansFamily');
    }
    const customFontFamily = settings.customFontFamily;

    return customFontFamily && fontStyle.key === 'Custom'
      ? `${customFontFamily}, ${fontStyle.value}`
      : fontStyle.value;
  }, [props.fontStyleOverride, settings.customFontFamily, settings.fontFamily]);

  useLayoutEffect(() => {
    if (props.page.root) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);

    const disposable = props.page.slots.rootAdded.subscribe(() => {
      disposable.unsubscribe();
      setIsLoading(false);
      setLongerLoading(false);
    });
    return () => {
      disposable.unsubscribe();
    };
  }, [loadStartTime, props.page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (isLoading) {
        setLongerLoading(true);
      }
    }, 20 * 1000);
    const reportErrorTimer = setTimeout(() => {
      if (isLoading) {
        track.doc.$.$.loadDoc({
          workspaceId: props.page.workspace.id,
          docId: props.page.id,
          time: Date.now() - loadStartTime,
          success: false,
        });
      }
    }, 60 * 1000);
    return () => {
      clearTimeout(timer);
      clearTimeout(reportErrorTimer);
    };
  }, [isLoading, loadStartTime, props.page]);

  useEffect(() => {
    const controller = new AbortController();
    workspaceService.workspace.engine.doc
      .waitForDocLoaded(props.page.id, controller.signal)
      .then(() => {
        if (controller.signal.aborted) return;
        track.doc.$.$.loadDoc({
          workspaceId: props.page.workspace.id,
          docId: props.page.id,
          time: Date.now() - loadStartTime,
          success: true,
        });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        track.doc.$.$.loadDoc({
          workspaceId: props.page.workspace.id,
          docId: props.page.id,
          time: Date.now() - loadStartTime,
          success: false,
        });
      });
    return () => controller.abort();
  }, [loadStartTime, props.page, workspaceService]);

  return (
    <Slot style={{ '--affine-font-family': fontFamily } as CSSProperties}>
      {isLoading ? (
        <EditorLoading longerLoading={longerLoading} />
      ) : (
        <BlockSuiteEditorImpl key={props.page.id} {...props} />
      )}
    </Slot>
  );
};
