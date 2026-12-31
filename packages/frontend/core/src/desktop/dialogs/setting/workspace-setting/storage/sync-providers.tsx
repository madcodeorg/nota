import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useLiveData, useService } from '@nota/infra';
import {
  CaretDownIcon,
  CloudArrowUpIcon,
  GoogleDriveLogoIcon,
} from '@phosphor-icons/react';
import { useId, useState } from 'react';

import { GoogleDriveStoragePanel } from './google-drive';
import { GoogleDriveMaintenancePanel } from './google-drive-maintenance';
import { NotaSyncStoragePanel } from './nota-sync';
import * as styles from './storage.css';

const providers = [
  {
    id: 'nota-sync',
    name: 'Nota Cloud',
    icon: CloudArrowUpIcon,
    description: '1 GB free',
  },
  {
    id: 'google-drive',
    name: 'Google Drive',
    icon: GoogleDriveLogoIcon,
    description: 'Your storage',
  },
] as const;

export function SyncProviders() {
  const { flavour } = useService(WorkspaceService).workspace;
  const account = useLiveData(useService(NotaSyncService).user$);
  const id = useId();
  const [expanded, setExpanded] = useState<string | null>(
    flavour === 'local' ? (account ? 'nota-sync' : null) : flavour
  );

  return (
    <div className={styles.providers}>
      {providers.map(({ id: provider, name, icon: Icon, description }) => {
        const active = flavour === provider;
        // Changing providers requires a local copy first.
        if (flavour !== 'local' && !active) return null;
        const open = expanded === provider;
        const panelId = id + provider;
        const email = provider === 'nota-sync' ? account?.email : null;
        return (
          <div key={provider} className={styles.provider}>
            <button
              type="button"
              className={styles.providerButton}
              aria-label={name}
              aria-describedby={panelId + '-description'}
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setExpanded(open ? null : provider)}
            >
              <span className={styles.providerIcon} data-provider={provider}>
                <Icon size={20} weight="duotone" aria-hidden />
              </span>
              <span className={styles.providerInfo}>
                <strong className={styles.providerName}>{name}</strong>
                <span
                  className={styles.providerDescription}
                  id={panelId + '-description'}
                  title={email || undefined}
                >
                  {email && !active ? 'Local only · ' : null}
                  {email || (active ? 'Manage sync' : description)}
                </span>
              </span>
              <CaretDownIcon className={styles.caret} size={18} aria-hidden />
            </button>
            {/* Keep in-progress sign-in and one-time recovery keys on collapse. */}
            <div id={panelId} hidden={!open} className={styles.providerBody}>
              {provider === 'nota-sync' ? (
                <NotaSyncStoragePanel embedded />
              ) : (
                <>
                  <GoogleDriveStoragePanel />
                  {active ? <GoogleDriveMaintenancePanel /> : null}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
