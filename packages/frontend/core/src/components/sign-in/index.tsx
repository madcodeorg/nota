import { Button } from '@nota/component/ui/button';
import type { AuthSessionStatus } from '@nota/core/modules/cloud/entities/session';
import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { useLiveData, useService } from '@nota/infra';

import { NotaAccountPanel } from './nota-account';
import * as style from './style.css';

export type SignInStep =
  'signIn' | 'signInWithPassword' | 'signInWithEmail' | 'addSelfhosted';

export interface SignInState {
  step: SignInStep;
  email?: string;
  hasPassword?: boolean;
  redirectUrl?: string;
  initialServerBaseUrl?: string;
}

export const SignInPanel = ({
  onSkip,
  onAuthenticated,
  standalone = false,
  redirect = false,
}: {
  onAuthenticated?: (status: AuthSessionStatus) => void;
  standalone?: boolean;
  redirect?: boolean;
  onSkip: () => void;
  server?: string;
  initStep?: SignInStep | undefined;
}) => {
  const sync = useService(NotaSyncService);
  const user = useLiveData(sync.user$);

  return (
    <div className={style.skipSection}>
      <NotaAccountPanel
        signInOnly
        redirect={redirect}
        onReady={opened => {
          if (!standalone || !opened) onAuthenticated?.('authenticated');
        }}
      />
      <Button variant="plain" onClick={onSkip} className={style.skipLink}>
        {user ? 'Continue to Nota' : 'Continue without signing in'}
      </Button>
    </div>
  );
};
