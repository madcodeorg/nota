import { useEffect, useState } from 'react';

const CODE_STORAGE_KEY = 'nota-google-auth-code';
const CODE_STORAGE_TIMEOUT = 30_000;
const LOOPBACK_FLOW_QUERY_PARAM = 'nota_flow';

function createCallbackPayload(params: URLSearchParams) {
  const brokerCode = params.get('broker_code');
  const code = params.get('code');
  const error = params.get('error');
  const brokerFlow = params.get(LOOPBACK_FLOW_QUERY_PARAM);
  const directFlow = params.get('state');
  const flowId =
    brokerFlow && directFlow && brokerFlow !== directFlow
      ? null
      : (brokerFlow ?? directFlow);

  return {
    type: 'google-auth-callback',
    ...(brokerCode ? { brokerCode } : {}),
    ...(code ? { code } : {}),
    ...(error ? { error } : {}),
    ...(flowId ? { flowId } : {}),
  };
}

function storeCallback(payload: ReturnType<typeof createCallbackPayload>) {
  const value = JSON.stringify(payload);
  localStorage.setItem(CODE_STORAGE_KEY, value);
  setTimeout(() => {
    if (localStorage.getItem(CODE_STORAGE_KEY) === value) {
      localStorage.removeItem(CODE_STORAGE_KEY);
    }
  }, CODE_STORAGE_TIMEOUT);
}

const GoogleAuthCallbackInner = () => {
  const [status, setStatus] = useState<'processing' | 'done' | 'error'>(
    'processing'
  );
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payload = createCallbackPayload(params);
    const hasAuthResult = Boolean(payload.code || payload.brokerCode);

    if (payload.error) {
      setStatus('error');
      setErrorMsg(payload.error);
      if (window.opener) {
        window.opener.postMessage(payload, window.location.origin);
      } else if (payload.flowId) {
        storeCallback(payload);
      }
      return;
    }

    if (!hasAuthResult) {
      setStatus('error');
      setErrorMsg('No authorization code received');
      return;
    }

    // If opened as popup, send code to opener
    if (window.opener) {
      try {
        window.opener.postMessage(payload, '*');
      } catch {
        // cross-origin restrictions
      }
      setStatus('done');
      setTimeout(() => {
        try {
          window.close();
        } catch {
          /* ignore */
        }
      }, 300);
      return;
    }

    // The original tab polls for its own flow when there is no popup opener.
    storeCallback(payload);

    setStatus('done');
  }, []);

  if (status === 'error') {
    const needsConsent = errorMsg === 'privacy_policy_required';
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          fontFamily: 'system-ui, sans-serif',
          fontSize: 16,
          color: needsConsent ? '#333' : '#c62828',
        }}
      >
        {needsConsent
          ? 'Return to Nota and try Google sign-in again.'
          : `Authentication failed: ${errorMsg}`}
      </div>
    );
  }

  if (status === 'done' && !window.opener) {
    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          height: '100vh',
          fontFamily: 'system-ui, sans-serif',
          fontSize: 16,
          color: '#333',
          gap: 16,
        }}
      >
        <div style={{ fontSize: 24, color: '#34A853' }}>&#10003;</div>
        <div>Signed in to Nota.</div>
        <div style={{ fontSize: 13, color: '#666' }}>
          You can close this tab and return to Nota.
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        fontFamily: 'system-ui, sans-serif',
        fontSize: 16,
        color: '#666',
      }}
    >
      Connecting to Google services...
    </div>
  );
};

export const Component = GoogleAuthCallbackInner;
export { GoogleAuthCallbackInner as GoogleAuthCallback };
