import {
  type DialogComponentProps,
  type GLOBAL_DIALOG_SCHEMA,
  GlobalDialogService,
  WorkspaceDialogService,
} from '@nota/core/modules/dialogs';
import type { WORKSPACE_DIALOG_SCHEMA } from '@nota/core/modules/dialogs/constant';
import { useLiveData, useService } from '@nota/infra';
import { lazy, Suspense } from 'react';

const ImportDialog = lazy(() =>
  import('@nota/core/desktop/dialogs/import').then(m => ({
    default: m.ImportDialog,
  }))
);
const CreateWorkspaceDialog = lazy(() =>
  import('./create-workspace').then(m => ({ default: m.CreateWorkspaceDialog }))
);
const CollectionSelectorDialog = lazy(() =>
  import('./selectors/collection-selector').then(m => ({
    default: m.CollectionSelectorDialog,
  }))
);
const DateSelectorDialog = lazy(() =>
  import('./selectors/date-selector').then(m => ({
    default: m.DateSelectorDialog,
  }))
);
const DocSelectorDialog = lazy(() =>
  import('./selectors/doc-selector').then(m => ({
    default: m.DocSelectorDialog,
  }))
);
const TagSelectorDialog = lazy(() =>
  import('./selectors/tag-selector').then(m => ({
    default: m.TagSelectorDialog,
  }))
);
const SettingDialog = lazy(() =>
  import('./setting').then(m => ({ default: m.SettingDialog }))
);
const SignInDialog = lazy(() =>
  import('./sign-in').then(m => ({ default: m.SignInDialog }))
);

const GLOBAL_DIALOGS = {
  'create-workspace': CreateWorkspaceDialog,
  //   'import-workspace': ImportWorkspaceDialog,
  //   'import-template': ImportTemplateDialog,
  'sign-in': SignInDialog,
} satisfies {
  [key in keyof GLOBAL_DIALOG_SCHEMA]?: React.ComponentType<
    DialogComponentProps<GLOBAL_DIALOG_SCHEMA[key]>
  >;
};

const WORKSPACE_DIALOGS = {
  //   'doc-info': DocInfoDialog,
  //   'collection-editor': CollectionEditorDialog,
  'tag-selector': TagSelectorDialog,
  'doc-selector': DocSelectorDialog,
  'collection-selector': CollectionSelectorDialog,
  'date-selector': DateSelectorDialog,
  setting: SettingDialog,
  import: ImportDialog,
} satisfies {
  [key in keyof WORKSPACE_DIALOG_SCHEMA]?: React.ComponentType<
    DialogComponentProps<WORKSPACE_DIALOG_SCHEMA[key]>
  >;
};

export const GlobalDialogs = () => {
  const globalDialogService = useService(GlobalDialogService);
  const dialogs = useLiveData(globalDialogService.dialogs$);
  if (dialogs.length === 0) {
    return null;
  }
  return (
    <Suspense>
      {dialogs.map(dialog => {
        const DialogComponent =
          GLOBAL_DIALOGS[dialog.type as keyof typeof GLOBAL_DIALOGS];
        if (!DialogComponent) {
          return null;
        }
        return (
          <DialogComponent
            key={dialog.id}
            {...(dialog.props as any)}
            close={(result?: unknown) => {
              globalDialogService.close(dialog.id, result);
            }}
          />
        );
      })}
    </Suspense>
  );
};

export const WorkspaceDialogs = () => {
  const workspaceDialogService = useService(WorkspaceDialogService);
  const dialogs = useLiveData(workspaceDialogService.dialogs$);
  return dialogs.map(dialog => {
    const DialogComponent =
      WORKSPACE_DIALOGS[dialog.type as keyof typeof WORKSPACE_DIALOGS];
    if (!DialogComponent) return null;
    return (
      <Suspense key={dialog.id} fallback={null}>
        <DialogComponent
          {...(dialog.props as any)}
          close={(result?: unknown) => {
            workspaceDialogService.close(dialog.id, result);
          }}
        />
      </Suspense>
    );
  });
};
