import './ai-chat-composer-tip';

import { SignalWatcher, WithDisposable } from '@blocksuite/affine/global/lit';
import type { EditorHost } from '@blocksuite/affine/std';
import { ShadowlessElement } from '@blocksuite/affine/std';
import { uuidv4 } from '@blocksuite/affine/store';
import type {
  FeatureFlagService,
  NotificationService,
} from '@blocksuite/affine-shared/services';
import type {
  ContextEmbedStatus,
  CopilotChatHistoryFragment,
} from '@nota/core/blocksuite/ai/provider/types';
import type {
  AIDraftService,
  AIToolsConfigService,
} from '@nota/core/modules/ai-button';
import type { AIModelService } from '@nota/core/modules/ai-button/services/models';
import type { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { css, html, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';

import {
  type AIChatParams,
  AIProvider,
  type AISendParams,
} from '../../provider';
import type { SearchMenuConfig } from '../ai-chat-add-context';
import type {
  AttachmentChip,
  ChatChip,
  CollectionChip,
  DocChip,
  DocDisplayConfig,
  FileChip,
  SelectedContextChip,
  TagChip,
} from '../ai-chat-chips';
import {
  findChipIndex,
  isAttachmentChip,
  isCollectionChip,
  isDocChip,
  isFileChip,
  isSelectedContextChip,
  isTagChip,
  omitChip,
} from '../ai-chat-chips';
import type { AIChatInputContext, AIReasoningConfig } from '../ai-chat-input';
import { MAX_IMAGE_COUNT } from '../ai-chat-input/const';

export class AIChatComposer extends SignalWatcher(
  WithDisposable(ShadowlessElement)
) {
  static override styles = css`
    .chat-panel-footer {
      margin: 8px 0px;
      display: flex;
      flex-direction: column;
      gap: 4px;
      color: var(--affine-text-secondary-color);
      font-size: 12px;
      user-select: none;
    }
  `;

  @property({ attribute: false })
  accessor independentMode: boolean | undefined;

  @property({ attribute: false })
  accessor host: EditorHost | null | undefined;

  @property({ attribute: false })
  accessor workspaceId!: string;

  @property({ attribute: false })
  accessor docId: string | undefined;

  @property({ attribute: false })
  accessor session!: CopilotChatHistoryFragment | null | undefined;

  @property({ attribute: false })
  accessor createSession!: () => Promise<
    CopilotChatHistoryFragment | undefined
  >;

  @property({ attribute: false })
  accessor chatContextValue!: AIChatInputContext;

  @property({ attribute: false })
  accessor updateContext!: (context: Partial<AIChatInputContext>) => void;

  @property({ attribute: false })
  accessor onEmbeddingProgressChange:
    ((count: Record<ContextEmbedStatus, number>) => void) | undefined;

  @property({ attribute: false })
  accessor docDisplayConfig!: DocDisplayConfig;

  @property({ attribute: false })
  accessor reasoningConfig!: AIReasoningConfig;

  @property({ attribute: false })
  accessor searchMenuConfig!: SearchMenuConfig;

  @property({ attribute: false })
  accessor onChatSuccess: (() => void) | undefined;

  @property({ attribute: false })
  accessor trackOptions: BlockSuitePresets.TrackerOptions | undefined;

  @property({ attribute: false })
  accessor portalContainer: HTMLElement | null = null;

  @property({ attribute: false })
  accessor affineWorkspaceDialogService!: WorkspaceDialogService;

  @property({ attribute: false })
  accessor notificationService!: NotificationService;

  @property({ attribute: false })
  accessor aiDraftService: AIDraftService | undefined;

  @property({ attribute: false })
  accessor aiToolsConfigService!: AIToolsConfigService;

  @property({ attribute: false })
  accessor affineFeatureFlagService!: FeatureFlagService;

  @property({ attribute: false })
  accessor aiModelService!: AIModelService;

  @state()
  accessor chips: ChatChip[] = [];

  @state()
  accessor isChipsCollapsed = false;

  private contextRequest?: Promise<string | undefined>;
  private selectionReady: Promise<void> = Promise.resolve();
  private restoreReady: Promise<void> = Promise.resolve();

  override render() {
    return html`
      <chat-panel-chips
        .chips=${this.chips}
        .isCollapsed=${this.isChipsCollapsed}
        .independentMode=${this.independentMode}
        .addChip=${this.addChip}
        .updateChip=${this.updateChip}
        .removeChip=${this.removeChip}
        .toggleCollapse=${this.toggleChipsCollapse}
        .docDisplayConfig=${this.docDisplayConfig}
        .portalContainer=${this.portalContainer}
        .addImages=${this.addImages}
      ></chat-panel-chips>
      <ai-chat-input
        .independentMode=${this.independentMode}
        .host=${this.host}
        .workspaceId=${this.workspaceId}
        .docId=${this.docId}
        .session=${this.session}
        .chips=${this.chips}
        .waitForSelection=${this.waitForSelection}
        .addChip=${this.addChip}
        .addImages=${this.addImages}
        .createSession=${this.createSession}
        .chatContextValue=${this.chatContextValue}
        .updateContext=${this.updateContext}
        .reasoningConfig=${this.reasoningConfig}
        .docDisplayConfig=${this.docDisplayConfig}
        .searchMenuConfig=${this.searchMenuConfig}
        .affineFeatureFlagService=${this.affineFeatureFlagService}
        .aiDraftService=${this.aiDraftService}
        .aiToolsConfigService=${this.aiToolsConfigService}
        .notificationService=${this.notificationService}
        .affineWorkspaceDialogService=${this.affineWorkspaceDialogService}
        .aiModelService=${this.aiModelService}
        .portalContainer=${this.portalContainer}
        .onChatSuccess=${this.onChatSuccess}
        .trackOptions=${this.trackOptions}
        .isContextProcessing=${this.isContextProcessing}
      ></ai-chat-input>
      <div class="chat-panel-footer">
        <ai-chat-composer-tip
          .tips=${[
            html`<span>AI outputs can be misleading or wrong</span>`,
          ].filter(Boolean)}
          .loop=${false}
        ></ai-chat-composer-tip>
      </div>
    </div>`;
  }

  override connectedCallback() {
    super.connectedCallback();
    this._disposables.add(
      AIProvider.slots.requestOpenWithChat.subscribe(this.beforeChatContextSend)
    );
    this._disposables.add(
      AIProvider.slots.requestSendWithChat.subscribe(this.beforeChatContextSend)
    );
  }

  protected override willUpdate(changedProperties: PropertyValues): void {
    const previous = changedProperties.get('session') as
      CopilotChatHistoryFragment | null | undefined;
    if (
      changedProperties.has('session') &&
      previous?.sessionId !== this.session?.sessionId &&
      // Attaching the first file can itself create the session.
      (previous || !this.contextRequest)
    ) {
      this.contextRequest = undefined;
      this.selectionReady = Promise.resolve();
      this.updateChips([]);
      const sessionId = this.session?.sessionId;
      this.restoreReady = sessionId
        ? this.initChips(sessionId).catch(() => {
            if (sessionId === this.session?.sessionId)
              this.notificationService.toast(
                'Could not restore chat attachments. Reattach any files you need.'
              );
          })
        : Promise.resolve();
    }
    if (
      changedProperties.has('chatContextValue') &&
      changedProperties.get('chatContextValue')?.status !== 'loading' &&
      this.chatContextValue.status === 'loading' &&
      this.isChipsCollapsed === false
    ) {
      this.isChipsCollapsed = true;
    }
  }

  private readonly beforeChatContextSend = (
    params: AISendParams | AIChatParams | null
  ) => {
    if (!params) return;

    const { context, host } = params;
    if (this.host !== host || !context) return;

    this.updateContext(context);
    if (
      context.docs ||
      context.attachments ||
      context.snapshot ||
      context.combinedElementsMarkdown ||
      context.html
    ) {
      // Programmatic sends also need to wait for the selected files.
      this.selectionReady = this.addSelectedContextChip(context);
      this.selectionReady.catch(console.error);
    }
  };

  private get isContextProcessing() {
    return this.chips.some(chip => chip.state === 'processing');
  }

  private readonly waitForSelection = async () => {
    await Promise.all([this.selectionReady, this.restoreReady]);
    await this.updateComplete;
  };

  private readonly createContextId = async () => {
    // Multiple uploads in a new chat must share one session and context.
    if (!this.contextRequest) {
      const request = this.createSession().then(
        session =>
          session &&
          AIProvider.context?.createContext(this.workspaceId, session.sessionId)
      );
      this.contextRequest = request;
      try {
        const id = await request;
        if (!id) throw new Error('Unable to create chat context.');
        return id;
      } catch (error) {
        if (this.contextRequest === request) this.contextRequest = undefined;
        throw error;
      }
    }
    return this.contextRequest;
  };

  private readonly initChips = async (sessionId: string) => {
    const restored = await AIProvider.context?.getContextDocsAndFiles(
      this.workspaceId,
      sessionId
    );
    if (!restored || this.session?.sessionId !== sessionId) return;
    this.contextRequest = Promise.resolve(restored.id);
    const { docs, files, tags, collections } = restored;

    const docChips: DocChip[] = docs.map(doc => ({
      docId: doc.id,
      state: doc.status || 'processing',
      createdAt: doc.createdAt,
    }));

    const fileChips: FileChip[] = files.map(file => ({
      file: new File([], file.name, { type: file.mimeType }),
      blobId: file.blobId,
      fileId: file.id,
      state: file.status,
      tooltip: file.error,
      createdAt: file.createdAt,
    }));

    const tagChips: TagChip[] = tags.map(tag => ({
      tagId: tag.id,
      state: 'finished',
      createdAt: tag.createdAt,
    }));

    const collectionChips: CollectionChip[] = collections.map(collection => ({
      collectionId: collection.id,
      state: 'finished',
      createdAt: collection.createdAt,
    }));

    const chips: ChatChip[] = [
      ...docChips,
      ...fileChips,
      ...tagChips,
      ...collectionChips,
    ].sort((a, b) => {
      const aTime = a.createdAt ?? Date.now();
      const bTime = b.createdAt ?? Date.now();
      return aTime - bTime;
    });

    this.updateChips(chips);
  };

  private readonly updateChips = (chips: ChatChip[]) => {
    this.chips = chips;
    const count = { finished: 0, processing: 0, failed: 0 };
    for (const chip of chips) {
      if (chip.state !== 'candidate') count[chip.state]++;
    }
    this.onEmbeddingProgressChange?.(count);
  };

  private readonly updateChip = (
    chip: ChatChip,
    options: Partial<DocChip | FileChip | AttachmentChip>
  ) => {
    const index = findChipIndex(this.chips, chip);
    if (index === -1) {
      return;
    }
    const nextChip: ChatChip = {
      ...this.chips[index],
      ...options,
    };
    this.updateChips([
      ...this.chips.slice(0, index),
      nextChip,
      ...this.chips.slice(index + 1),
    ]);
  };

  private readonly addChip = async (
    chip: ChatChip,
    silent: boolean = false
  ) => {
    const restore = this.restoreReady;
    await restore;
    if (restore !== this.restoreReady) return;
    this.isChipsCollapsed = false;
    // if already exists
    const index = findChipIndex(this.chips, chip);
    if (index !== -1) {
      if (!silent) {
        this.notificationService.toast('chip already exists');
      }
      return;
    }
    this.updateChips([...this.chips, chip]);
    await this.addToContext(chip);
  };

  private readonly removeChip = async (chip: ChatChip) => {
    if (isSelectedContextChip(chip)) {
      this.updateContext({
        snapshot: null,
        combinedElementsMarkdown: null,
        html: null,
      });
    } else if (this.contextRequest) {
      const request = this.contextRequest;
      try {
        await this.removeFromContext(chip);
        if (request !== this.contextRequest) return;
      } catch {
        this.notificationService.toast(
          'Could not remove this attachment. Try again.'
        );
        return;
      }
    }
    this.updateChips(omitChip(this.chips, chip));
  };

  private readonly addSelectedContextChip = async (
    context: Partial<AIChatInputContext>
  ) => {
    const {
      attachments = [],
      snapshot,
      combinedElementsMarkdown,
      docs = [],
      html,
    } = context;
    await this.removeSelectedContextChip();
    const chip: SelectedContextChip = {
      uuid: uuidv4(),
      snapshot: snapshot ?? null,
      combinedElementsMarkdown: combinedElementsMarkdown ?? null,
      html: html ?? null,
      state: 'finished',
    };
    await Promise.all([
      this.addChip(chip, true),
      ...docs.map(docId =>
        this.addChip(
          {
            docId,
            state: 'processing',
          },
          true
        )
      ),
      ...attachments.map(attachment =>
        this.addChip(
          {
            sourceId: attachment.sourceId,
            name: attachment.name,
            state: 'processing',
          },
          true
        )
      ),
    ]);
  };

  private readonly removeSelectedContextChip = async () => {
    const selectedContextChip = this.chips.find(c => isSelectedContextChip(c));
    if (selectedContextChip) {
      this.updateChips(omitChip(this.chips, selectedContextChip));
    }
  };

  private readonly addToContext = async (chip: ChatChip) => {
    if (isDocChip(chip)) {
      return await this.addDocToContext(chip);
    }
    if (isFileChip(chip) || isAttachmentChip(chip)) {
      return await this.addFileToContext(chip);
    }
    if (isTagChip(chip)) {
      return await this.addTagToContext(chip);
    }
    if (isCollectionChip(chip)) {
      return await this.addCollectionToContext(chip);
    }
    return null;
  };

  private readonly addDocToContext = async (chip: DocChip) => {
    try {
      const contextId = await this.createContextId();
      if (!contextId || !AIProvider.context) {
        throw new Error('Context not found');
      }
      const ref = await AIProvider.context.addContextDoc({
        contextId,
        docId: chip.docId,
      });
      const current = this.chips[findChipIndex(this.chips, chip)];
      if (current?.state === 'processing') {
        this.updateChip(chip, { state: ref.status ?? 'failed' });
      }
    } catch (e) {
      this.updateChip(chip, {
        state: 'failed',
        tooltip: e instanceof Error ? e.message : 'Add context doc error',
      });
    }
  };

  private readonly addFileToContext = async (
    chip: FileChip | AttachmentChip
  ) => {
    try {
      const contextId = await this.createContextId();
      if (!contextId || !AIProvider.context) {
        throw new Error('Context not found');
      }
      let file: File;
      if (isFileChip(chip)) {
        file = chip.file;
      } else {
        const blob = await this.host?.store.blobSync.get(chip.sourceId);
        if (!blob) throw new Error('Attachment not available on this device.');
        file = new File([blob], chip.name, { type: blob.type });
      }
      const contextFile = await AIProvider.context.addContextFile(file, {
        contextId,
      });
      this.updateChip(chip, {
        state: contextFile.status,
        blobId: contextFile.blobId,
        fileId: contextFile.id,
      });
    } catch (e) {
      this.updateChip(chip, {
        state: 'failed',
        tooltip: e instanceof Error ? e.message : 'Add context file error',
      });
    }
  };

  private readonly addTagToContext = async (chip: TagChip) => {
    try {
      const contextId = await this.createContextId();
      if (!contextId || !AIProvider.context) {
        throw new Error('Context not found');
      }
      // TODO: server side docIds calculation
      const docIds = this.docDisplayConfig.getTagPageIds(chip.tagId);
      await AIProvider.context.addContextTag({
        contextId,
        tagId: chip.tagId,
        docIds,
      });
      this.updateChip(chip, {
        state: 'finished',
      });
    } catch (e) {
      this.updateChip(chip, {
        state: 'failed',
        tooltip: e instanceof Error ? e.message : 'Add context tag error',
      });
    }
  };

  private readonly addCollectionToContext = async (chip: CollectionChip) => {
    try {
      const contextId = await this.createContextId();
      if (!contextId || !AIProvider.context) {
        throw new Error('Context not found');
      }
      // TODO: server side docIds calculation
      const docIds = this.docDisplayConfig.getCollectionPageIds(
        chip.collectionId
      );
      await AIProvider.context.addContextCollection({
        contextId,
        collectionId: chip.collectionId,
        docIds,
      });
      this.updateChip(chip, {
        state: 'finished',
      });
    } catch (e) {
      this.updateChip(chip, {
        state: 'failed',
        tooltip:
          e instanceof Error ? e.message : 'Add context collection error',
      });
    }
  };

  private readonly removeFromContext = async (
    chip: ChatChip
  ): Promise<boolean> => {
    const contextId = await this.contextRequest;
    if (!contextId || !AIProvider.context) {
      return true;
    }
    if (isDocChip(chip)) {
      return await AIProvider.context.removeContextDoc({
        contextId,
        docId: chip.docId,
      });
    }
    if ((isFileChip(chip) || isAttachmentChip(chip)) && chip.fileId) {
      return await AIProvider.context.removeContextFile({
        contextId,
        fileId: chip.fileId,
      });
    }
    if (isTagChip(chip)) {
      return await AIProvider.context.removeContextTag({
        contextId,
        tagId: chip.tagId,
      });
    }
    if (isCollectionChip(chip)) {
      return await AIProvider.context.removeContextCollection({
        contextId,
        collectionId: chip.collectionId,
      });
    }
    return true;
  };

  private readonly toggleChipsCollapse = () => {
    this.isChipsCollapsed = !this.isChipsCollapsed;
  };

  private readonly addImages = (images: File[]) => {
    const oldImages = this.chatContextValue.images;
    if (oldImages.length + images.length > MAX_IMAGE_COUNT) {
      this.notificationService.toast(
        `You can only upload up to ${MAX_IMAGE_COUNT} images`
      );
    }
    this.updateContext({
      images: [...oldImages, ...images].slice(0, MAX_IMAGE_COUNT),
    });
  };
}
