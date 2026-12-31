import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { useLiveData, useService } from '@nota/infra';

export type AccountDisplayInfo = {
  avatar: string | null;
  email: string;
  id: string;
  name: string;
};

export function useAccountDisplay(): AccountDisplayInfo | null {
  const sync = useService(NotaSyncService);
  const user = useLiveData(sync.user$);
  const status = useLiveData(sync.status$);
  if (!user || status === 'signed-out' || status === 'connecting') return null;

  return {
    avatar: user.avatarUrl,
    email: user.email,
    id: user.id,
    name:
      user.displayName?.trim() || user.email.split('@')[0] || 'Nota account',
  };
}
