import { SignInPanel, type SignInStep } from '@nota/core/components/sign-in';
import type { AuthSessionStatus } from '@nota/core/modules/cloud/entities/session';
import { useCallback } from 'react';

import { MobileSignInLayout } from './layout';

export const MobileSignInPanel = ({
  onClose,
  standalone,
  server,
  initStep,
}: {
  onClose: () => void;
  standalone?: boolean;
  server?: string;
  initStep?: SignInStep;
}) => {
  const onAuthenticated = useCallback(
    (status: AuthSessionStatus) => {
      if (status === 'authenticated') {
        onClose();
      }
    },
    [onClose]
  );

  return (
    <MobileSignInLayout>
      <SignInPanel
        standalone={standalone}
        onSkip={onClose}
        onAuthenticated={onAuthenticated}
        server={server}
        initStep={initStep}
      />
    </MobileSignInLayout>
  );
};
