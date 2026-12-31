import { ZipTransformer } from '@blocksuite/affine/widgets/linked-doc';
import { Modal } from '@nota/component/ui/modal';
import {
  exportPageData,
  exportReadablePages,
} from '@nota/core/components/hooks/nota/use-export-page';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import {
  type DialogComponentProps,
  type WORKSPACE_DIALOG_SCHEMA,
  WorkspaceDialogService,
} from '@nota/core/modules/dialogs';
import { DocsService } from '@nota/core/modules/doc';
import {
  isUserOwnedWorkspaceFlavour,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { getAFFiNEWorkspaceSchema } from '@nota/core/modules/workspace/global-schema';
import { useService } from '@nota/infra';
import { countFeature } from '@nota/track';
import {
  CaretDownIcon,
  DownloadSimpleIcon,
  FileArrowDownIcon,
  FileArrowUpIcon,
  FolderOpenIcon,
} from '@phosphor-icons/react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';

import type { ImportType } from '../import';
import * as styles from './styles.css';

type Format = 'snapshot' | 'markdown' | 'html' | 'csv';

const ImportDialog = lazy(() =>
  import('../import').then(module => ({ default: module.ImportDialog }))
);

const sources = {
  markdown: ['Markdown', 'Choose one or more .md files.'],
  markdownZip: [
    'Markdown with files',
    'Choose a ZIP with notes and attachments.',
  ],
  html: ['HTML', 'Choose one or more HTML files.'],
  notion: ['Notion · HTML', 'Choose a Notion HTML export ZIP.'],
  notionMarkdown: ['Notion · Markdown', 'Choose a Notion Markdown export ZIP.'],
  obsidian: ['Obsidian', 'Choose your vault folder.'],
  bear: ['Bear', 'Choose a Bear backup.'],
  docx: ['Word', 'Choose a .docx file.'],
  csv: ['CSV', 'Preview columns before importing.'],
  snapshot: ['Nota snapshot', 'Choose a Nota snapshot ZIP.'],
  dotaffinefile: ['Workspace backup', 'Restore a backup as a new workspace.'],
} satisfies Record<ImportType, [string, string]>;

const formats = {
  snapshot: [
    'Nota snapshot',
    'Editable notes, properties and available files.',
  ],
  markdown: ['Markdown', 'Markdown notes and available files in one ZIP.'],
  html: ['HTML', 'HTML pages and available files in one ZIP.'],
  csv: ['CSV · Databases', 'Includes all databases in the selected notes.'],
} satisfies Record<Format, [string, string]>;

type DataToolsProps = DialogComponentProps<
  WORKSPACE_DIALOG_SCHEMA['data-tools']
>;

type TransferMode = 'import' | 'export';

export function DataToolsPanel({
  docIds: initialDocIds,
  initialMode = 'export',
  onImported,
  onOpenBackup,
}: {
  docIds?: string[];
  initialMode?: TransferMode;
  onImported?: DataToolsProps['close'];
  onOpenBackup?: () => void;
}) {
  const workspace = useService(WorkspaceService).workspace;
  const docsService = useService(DocsService);
  const dialogs = useService(WorkspaceDialogService);
  const [scope, setScope] = useState<'workspace' | 'pages'>(
    initialDocIds?.length ? 'pages' : 'workspace'
  );
  const [docIds, setDocIds] = useState(initialDocIds ?? []);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const controller = useRef<AbortController | undefined>(undefined);
  const local = isUserOwnedWorkspaceFlavour(workspace.flavour);
  useEffect(() => () => controller.current?.abort(), []);

  const [mode, setMode] = useState<TransferMode>(
    local ? initialMode : 'import'
  );
  const [source, setSource] = useState<ImportType>('markdown');
  const [format, setFormat] = useState<Format>('snapshot');
  const clearFeedback = () => {
    setMessage(undefined);
    setError(undefined);
  };
  const exportContent = useAsyncCallback(
    async (format: Format) => {
      if (controller.current || !local) return;
      const request = new AbortController();
      controller.current = request;
      setBusy(true);
      clearFeedback();
      const opened: ReturnType<DocsService['open']>[] = [];
      try {
        const ids =
          scope === 'workspace'
            ? workspace.docCollection.meta.docMetas
                .filter(meta => !meta.trash)
                .map(meta => meta.id)
            : docIds;
        if (!ids.length) throw new Error('Choose at least one page to export.');
        for (const id of ids) {
          request.signal.throwIfAborted();
          const entry = docsService.open(id);
          opened.push(entry);
          await workspace.engine.doc.waitForDocLoaded(id, request.signal);
        }
        await workspace.engine.doc.waitForUpdated(undefined, request.signal);
        request.signal.throwIfAborted();
        const pages = opened.map(entry => entry.doc.blockSuiteDoc);
        if (format === 'snapshot') {
          await ZipTransformer.exportDocs(
            workspace.docCollection,
            getAFFiNEWorkspaceSchema(),
            pages,
            request.signal
          );
        } else if (format === 'markdown' || format === 'html') {
          await exportReadablePages(pages, format, request.signal);
        } else {
          for (const page of pages) {
            request.signal.throwIfAborted();
            await exportPageData(page, format, request.signal);
          }
        }
        // A native file provider can finish saving after cancellation was requested.
        countFeature('export_completed');
        setMessage(
          `Exported ${pages.length} page${pages.length === 1 ? '' : 's'}.`
        );
      } catch (error) {
        if (
          (error === request.signal.reason && request.signal.aborted) ||
          (error instanceof DOMException && error.name === 'AbortError')
        ) {
          setMessage('Export cancelled.');
        } else {
          setError(
            error instanceof Error ? error.message : 'Could not export content.'
          );
        }
      } finally {
        opened.forEach(entry => entry.release());
        if (controller.current === request) {
          controller.current = undefined;
          setBusy(false);
        }
      }
    },
    [local, workspace, scope, docIds, docsService]
  );

  const needsNotes = scope === 'pages' && !docIds.length;
  const hint = needsNotes ? 'Choose at least one note.' : formats[format][1];
  return (
    <div className={styles.panel}>
      {local ? (
        <div
          className={styles.switcher}
          role="group"
          aria-label="Import or export"
        >
          <button
            type="button"
            disabled={busy}
            className={styles.tab}
            aria-pressed={mode === 'import'}
            aria-label="Import options"
            onClick={() => {
              clearFeedback();
              setMode('import');
            }}
          >
            <FileArrowDownIcon size={18} aria-hidden />
            Import
          </button>
          <button
            type="button"
            className={styles.tab}
            aria-pressed={mode === 'export'}
            aria-label="Export options"
            onClick={() => setMode('export')}
          >
            <FileArrowUpIcon size={18} aria-hidden />
            Export
          </button>
        </div>
      ) : null}
      {mode === 'import' ? (
        <Suspense fallback={<p role="status">Loading import options…</p>}>
          <ImportDialog
            close={result => {
              if (result) onImported?.(result);
            }}
            renderTrigger={onImport => (
              <>
                <label className={styles.field}>
                  Source
                  <select
                    value={source}
                    onChange={event =>
                      setSource(event.target.value as ImportType)
                    }
                  >
                    {Object.entries(sources).map(([value, [label]]) =>
                      value !== 'dotaffinefile' || BUILD_CONFIG.isElectron ? (
                        <option key={value} value={value}>
                          {label}
                        </option>
                      ) : null
                    )}
                  </select>
                  <CaretDownIcon size={15} aria-hidden />
                </label>
                <div className={styles.footer}>
                  <span>{sources[source][1]}</span>
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => onImport(source)}
                  >
                    <FolderOpenIcon size={17} aria-hidden />
                    {source === 'obsidian' ? 'Choose folder' : 'Choose files'}
                  </button>
                </div>
              </>
            )}
          />
        </Suspense>
      ) : (
        <>
          <label className={styles.field}>
            Include
            <select
              disabled={busy}
              value={scope}
              onChange={event => {
                clearFeedback();
                setScope(event.target.value as 'workspace' | 'pages');
                if (event.target.value === 'workspace' && format === 'csv') {
                  setFormat('snapshot');
                }
              }}
            >
              <option value="workspace">All active notes</option>
              <option value="pages">Selected notes</option>
            </select>
            <CaretDownIcon size={15} aria-hidden />
          </label>
          {scope === 'pages' ? (
            <button
              type="button"
              disabled={busy}
              className={styles.link}
              onClick={() =>
                dialogs.open('doc-selector', { init: docIds }, selected => {
                  if (selected) {
                    clearFeedback();
                    setDocIds(selected);
                  }
                })
              }
            >
              Choose notes ({docIds.length})
            </button>
          ) : null}
          <label className={styles.field}>
            Format
            <select
              disabled={busy}
              value={format}
              onChange={event => {
                clearFeedback();
                setFormat(event.target.value as Format);
              }}
            >
              {Object.entries(formats).map(([value, [label]]) =>
                value !== 'csv' || scope === 'pages' ? (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ) : null
              )}
            </select>
            <CaretDownIcon size={15} aria-hidden />
          </label>
          <div className={styles.footer}>
            {error ? (
              <span role="alert" className={styles.error}>
                {error}
              </span>
            ) : (
              <span role="status">
                {busy ? 'Preparing the export…' : (message ?? hint)}
              </span>
            )}
            {busy ? (
              <button
                type="button"
                className={styles.link}
                onClick={() => controller.current?.abort()}
              >
                Cancel export
              </button>
            ) : (
              <button
                type="button"
                disabled={needsNotes}
                className={styles.primary}
                onClick={() => exportContent(format)}
              >
                <DownloadSimpleIcon size={17} aria-hidden />
                Export
              </button>
            )}
          </div>
        </>
      )}
      {onOpenBackup ? (
        <button
          type="button"
          className={styles.link}
          disabled={busy}
          onClick={onOpenBackup}
        >
          Backup &amp; Sync
        </button>
      ) : null}
    </div>
  );
}

export function DataToolsDialog({ close, docIds }: DataToolsProps) {
  const workspace = useService(WorkspaceService).workspace;
  const dialogs = useService(WorkspaceDialogService);
  return (
    <Modal
      open
      onOpenChange={open => {
        if (!open) close();
      }}
      title={
        isUserOwnedWorkspaceFlavour(workspace.flavour)
          ? 'Import & export'
          : 'Import'
      }
      width={560}
    >
      <DataToolsPanel
        initialMode="import"
        docIds={docIds}
        onImported={close}
        onOpenBackup={
          BUILD_CONFIG.isElectron && workspace.flavour === 'local'
            ? () => {
                close();
                dialogs.open('setting', { activeTab: 'workspace:storage' });
              }
            : undefined
        }
      />
    </Modal>
  );
}
