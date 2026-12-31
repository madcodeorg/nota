import {
  type DialogComponentProps,
  type GLOBAL_DIALOG_SCHEMA,
  GlobalDialogService,
  WorkspaceDialogService,
} from '@nota/core/modules/dialogs';
import type { WORKSPACE_DIALOG_SCHEMA } from '@nota/core/modules/dialogs/constant';
import { useLiveData, useService } from '@nota/infra';
import { lazy, Suspense } from 'react';

const ChangePasswordDialog = lazy(() =>
  import('./change-password').then(m => ({ default: m.ChangePasswordDialog }))
);
const CollectionEditorDialog = lazy(() =>
  import('./collection-editor').then(m => ({
    default: m.CollectionEditorDialog,
  }))
);
const CreateWorkspaceDialog = lazy(() =>
  import('./create-workspace').then(m => ({
    default: m.CreateWorkspaceDialog,
  }))
);
const DataToolsDialog = lazy(() =>
  import('./data-tools').then(m => ({ default: m.DataToolsDialog }))
);
const DeletedAccountDialog = lazy(() =>
  import('./deleted-account').then(m => ({ default: m.DeletedAccountDialog }))
);
const DocInfoDialog = lazy(() =>
  import('./doc-info').then(m => ({ default: m.DocInfoDialog }))
);
const EnableCloudDialog = lazy(() =>
  import('./enable-cloud').then(m => ({ default: m.EnableCloudDialog }))
);
const ImportDialog = lazy(() =>
  import('./import').then(m => ({ default: m.ImportDialog }))
);
const ImportTemplateDialog = lazy(() =>
  import('./import-template').then(m => ({ default: m.ImportTemplateDialog }))
);
const ImportWorkspaceDialog = lazy(() =>
  import('./import-workspace').then(m => ({
    default: m.ImportWorkspaceDialog,
  }))
);
const CollectionSelectorDialog = lazy(() =>
  import('./selectors/collection').then(m => ({
    default: m.CollectionSelectorDialog,
  }))
);
const DateSelectorDialog = lazy(() =>
  import('./selectors/date').then(m => ({ default: m.DateSelectorDialog }))
);
const DocSelectorDialog = lazy(() =>
  import('./selectors/doc').then(m => ({ default: m.DocSelectorDialog }))
);
const TagSelectorDialog = lazy(() =>
  import('./selectors/tag').then(m => ({ default: m.TagSelectorDialog }))
);
const SettingDialog = lazy(() =>
  import('./setting').then(m => ({ default: m.SettingDialog }))
);
const SignInDialog = lazy(() =>
  import('./sign-in').then(m => ({ default: m.SignInDialog }))
);
const VerifyEmailDialog = lazy(() =>
  import('./verify-email').then(m => ({ default: m.VerifyEmailDialog }))
);

const GLOBAL_DIALOGS = {
  'create-workspace': CreateWorkspaceDialog,
  'import-workspace': ImportWorkspaceDialog,
  'import-template': ImportTemplateDialog,
  'sign-in': SignInDialog,
  'change-password': ChangePasswordDialog,
  'verify-email': VerifyEmailDialog,
  'enable-cloud': EnableCloudDialog,
  'deleted-account': DeletedAccountDialog,
} satisfies {
  [key in keyof GLOBAL_DIALOG_SCHEMA]?: React.ComponentType<
    DialogComponentProps<GLOBAL_DIALOG_SCHEMA[key]>
  >;
};

const WORKSPACE_DIALOGS = {
  'data-tools': DataToolsDialog,
  'doc-info': DocInfoDialog,
  'collection-editor': CollectionEditorDialog,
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
    <Suspense fallback={null}>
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
    if (!DialogComponent) {
      return null;
    }
    // Loading a picker must not suspend the Settings portal beneath it.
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
