import { Button } from '@nota/component/ui/button';
import type { NotaSyncService } from '@nota/core/modules/nota-sync';
import { useLiveData } from '@nota/infra';
import { useEffect, useRef, useState } from 'react';

import * as styles from './storage.css';

type PairingProps = {
  sync: NotaSyncService;
  receiving: boolean;
  busy: boolean;
  onReceivingChange?: (open: boolean) => void;
};

export function DevicePairing(props: PairingProps) {
  const available = useLiveData(props.sync.pairingAvailable$);
  const workspaces = useLiveData(props.sync.remoteWorkspaces$);
  if (!available || (props.receiving && !workspaces.length)) return null;
  return props.receiving ? <Receive {...props} /> : <Approve {...props} />;
}

function Receive({ sync, busy, onReceivingChange }: PairingProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    onReceivingChange?.(open);
  }, [open, onReceivingChange]);

  useEffect(() => {
    if (!open) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    const fail = () => {
      if (closed) return;
      setError('Pairing ended. Show a new QR code or use your recovery key.');
      setOpen(false);
    };
    async function poll(deadline: number) {
      if (closed) return;
      if (Date.now() >= deadline) return fail();
      try {
        if (!(await sync.claimPairing()) && !closed)
          timer = setTimeout(() => {
            poll(deadline).catch(fail);
          }, 3000);
      } catch {
        fail();
      }
    }
    async function start() {
      const { default: qr } = await import('qr-creator');
      if (closed) return;
      const { qrText, expiresAt } = await sync.startPairing();
      if (closed || !canvas.current) return;
      const deadline = Date.parse(expiresAt);
      if (!Number.isFinite(deadline) || deadline <= Date.now()) return fail();
      qr.render(
        {
          text: qrText,
          size: 456,
          radius: 0,
          quiet: 4,
          ecLevel: 'M',
          background: '#fff',
          fill: '#101812',
        },
        canvas.current
      );
      setReady(true);
      timer = setTimeout(() => {
        poll(deadline).catch(fail);
      }, 3000);
    }
    start().catch(fail);
    return () => {
      closed = true;
      clearTimeout(timer);
      sync.cancelPairing();
    };
  }, [sync, open]);

  return (
    <div className={styles.pairing}>
      {open ? (
        <>
          <strong>Unlock from your other device</strong>
          <span className={styles.subtleNote}>
            On your unlocked device, open your Nota profile → Advanced → Scan a
            QR code.
          </span>
          <canvas
            ref={canvas}
            hidden={!ready}
            className={styles.pairingMedia}
            aria-label="One-time pairing QR code"
          />
          <span role="status" className={styles.subtleNote}>
            {ready
              ? 'Waiting for approval. Code expires in 5 minutes.'
              : 'Preparing your code…'}
          </span>
          <Button onClick={() => setOpen(false)}>Cancel pairing</Button>
        </>
      ) : (
        <Button
          disabled={busy}
          onClick={() => {
            setReady(false);
            setError('');
            setOpen(true);
          }}
        >
          Show pairing QR code
        </Button>
      )}
      {error && (
        <span role="alert" className={styles.errorText}>
          {error}
        </span>
      )}
    </div>
  );
}

function Approve({ sync, busy }: PairingProps) {
  const [scanning, setScanning] = useState(false);
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!scanning) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    let stream: MediaStream | undefined;
    const stop = () => stream?.getTracks().forEach(track => track.stop());
    const fail = () => {
      if (closed) return;
      setScanning(false);
      setMessage(
        'Could not scan. Allow camera access or use your recovery key on the other device.'
      );
    };
    async function start() {
      const { default: read } = await import('jsqr');
      if (closed) return;
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      const player = video.current;
      if (closed || !player) {
        stop();
        return;
      }
      player.srcObject = stream;
      await player.play();
      if (closed) return;
      const frame = document.createElement('canvas');
      const ctx = frame.getContext('2d', { willReadFrequently: true });
      if (!ctx) return fail();
      const deadline = Date.now() + 60_000;
      function scan() {
        if (closed || !player || !ctx) return;
        if (Date.now() >= deadline) return fail();
        try {
          if (player.videoWidth && player.videoHeight) {
            const scale = Math.min(
              1,
              800 / Math.max(player.videoWidth, player.videoHeight)
            );
            frame.width = Math.round(player.videoWidth * scale);
            frame.height = Math.round(player.videoHeight * scale);
            ctx.drawImage(player, 0, 0, frame.width, frame.height);
            const pixels = ctx.getImageData(0, 0, frame.width, frame.height);
            const found = read(pixels.data, pixels.width, pixels.height, {
              inversionAttempts: 'dontInvert',
            });
            if (found) {
              setScanning(false);
              if (/^nota-pair-v1\.[\w-]{43}\.[\w-]{87}$/.test(found.data))
                setCode(found.data);
              else
                setMessage(
                  'Scan the pairing code in Nota on your other device.'
                );
              return;
            }
          }
          timer = setTimeout(scan, 250);
        } catch {
          fail();
        }
      }
      scan();
    }
    start().catch(fail);
    return () => {
      closed = true;
      clearTimeout(timer);
      stop();
    };
  }, [scanning]);

  async function approve() {
    setSending(true);
    try {
      await sync.approvePairing(code);
      setMessage('Device approved.');
    } catch {
      setMessage(
        'Pairing failed. Show a new code on your other device and try again.'
      );
    } finally {
      setCode('');
      setSending(false);
    }
  }

  return (
    <div className={styles.pairing}>
      <strong>Pair another device</strong>
      {code ? (
        <>
          <span className={styles.subtleNote}>
            Unlock notes on the scanned device? Only approve a code you opened
            yourself in Nota. Never approve a code sent to you.
          </span>
          <div className={styles.row}>
            <Button
              variant="primary"
              disabled={sending || busy}
              onClick={() => {
                approve().catch(() => setMessage('Pairing failed. Try again.'));
              }}
            >
              Approve device
            </Button>
            <Button disabled={sending} onClick={() => setCode('')}>
              Cancel
            </Button>
          </div>
        </>
      ) : scanning ? (
        <>
          <video
            ref={video}
            className={styles.pairingMedia}
            muted
            playsInline
            aria-label="Pairing camera"
          />
          <Button onClick={() => setScanning(false)}>Stop scanning</Button>
        </>
      ) : (
        <>
          <span className={styles.subtleNote}>
            On your other device, sign in to this account and choose Recovery
            options → Show pairing QR code.
          </span>
          <Button
            disabled={busy}
            onClick={() => {
              setMessage('');
              setScanning(true);
            }}
          >
            Scan a QR code
          </Button>
        </>
      )}
      {message && (
        <span className={styles.subtleNote} role="status">
          {message}
        </span>
      )}
    </div>
  );
}
