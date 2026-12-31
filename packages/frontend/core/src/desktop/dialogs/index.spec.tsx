// @vitest-environment happy-dom
import { Modal } from '@nota/component/ui/modal';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, test, vi } from 'vitest';

import { WorkspaceDialogs } from './index';

const dialogs = [{ id: 'settings', type: 'setting' }];
const selector = Promise.withResolvers<void>();

vi.mock('@nota/core/modules/dialogs', () => ({
  WorkspaceDialogService: class WorkspaceDialogService {},
  GlobalDialogService: class GlobalDialogService {},
}));
vi.mock('@nota/infra', () => ({
  useService: () => ({ close: () => dialogs.pop() }),
  useLiveData: () => dialogs,
}));

function SettingsPage() {
  const [tab, setTab] = useState('Appearance');
  return <button onClick={() => setTab('Backup & Sync')}>{tab}</button>;
}

vi.mock('./setting', () => ({
  SettingDialog: () => (
    <Modal open title="Settings">
      <SettingsPage />
    </Modal>
  ),
}));
vi.mock('./selectors/doc', async () => {
  await selector.promise;
  return {
    DocSelectorDialog: ({ close }: { close: () => void }) => (
      <Modal open title="Choose notes">
        <button onClick={() => close()}>Close picker</button>
      </Modal>
    ),
  };
});

afterEach(cleanup);

test('keeps the selected settings page mounted while a note picker loads and closes', async () => {
  // The modal's portal container needs a real custom element registry.
  vi.unstubAllGlobals();
  const view = render(<WorkspaceDialogs />);
  fireEvent.click(await screen.findByRole('button', { name: 'Appearance' }));
  const page = screen.getByRole('button', { name: 'Backup & Sync' });

  dialogs.push({ id: 'picker', type: 'doc-selector' });
  view.rerender(<WorkspaceDialogs />);
  expect(screen.getByRole('button', { name: 'Backup & Sync' })).toBe(page);

  selector.resolve();
  fireEvent.click(await screen.findByRole('button', { name: 'Close picker' }));
  view.rerender(<WorkspaceDialogs />);
  expect(screen.getByRole('button', { name: 'Backup & Sync' })).toBe(page);
});
