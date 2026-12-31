// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';

import { WorkspaceDialogs } from './index';

const closeDialog = vi.hoisted(() => vi.fn());
const dialogs: { id: string; type: string }[] = [];
const picker = Promise.withResolvers<void>();

vi.mock('@nota/core/desktop/dialogs/import', () => ({
  ImportDialog: ({ close }: { close: () => void }) => (
    <button onClick={() => close()}>Cancel import</button>
  ),
}));
vi.mock('@nota/core/modules/dialogs', () => ({
  WorkspaceDialogService: class WorkspaceDialogService {},
  GlobalDialogService: class GlobalDialogService {},
}));
vi.mock('@nota/infra', () => ({
  useService: () => ({ close: closeDialog }),
  useLiveData: () => dialogs,
}));
vi.mock('./selectors/collection-selector', () => ({
  CollectionSelectorDialog: () => null,
}));
vi.mock('./selectors/date-selector', () => ({
  DateSelectorDialog: () => null,
}));
vi.mock('./selectors/doc-selector', async () => {
  await picker.promise;
  return { DocSelectorDialog: () => <div>Choose notes</div> };
});
vi.mock('./selectors/tag-selector', () => ({ TagSelectorDialog: () => null }));
vi.mock('./setting', () => ({
  SettingDialog: () => <button>Export</button>,
}));
vi.mock('./sign-in', () => ({ SignInDialog: () => null }));

afterEach(() => {
  cleanup();
  dialogs.length = 0;
});

test('mobile routes import to the workspace dialog and returns cancellation to the requesting workspace', async () => {
  dialogs.push({ id: 'import-id', type: 'import' });
  render(<WorkspaceDialogs />);
  fireEvent.click(await screen.findByRole('button', { name: 'Cancel import' }));
  expect(closeDialog).toHaveBeenCalledWith('import-id', undefined);
});

test('keeps mobile settings visible while the export note picker loads', async () => {
  dialogs.push({ id: 'settings', type: 'setting' });
  const view = render(<WorkspaceDialogs />);
  const action = await screen.findByRole('button', { name: 'Export' });

  dialogs.push({ id: 'picker', type: 'doc-selector' });
  view.rerender(<WorkspaceDialogs />);
  expect(screen.getByRole('button', { name: 'Export' })).toBe(action);

  picker.resolve();
  await screen.findByText('Choose notes');
  dialogs.pop();
  view.rerender(<WorkspaceDialogs />);
  expect(screen.getByRole('button', { name: 'Export' })).toBe(action);
});
