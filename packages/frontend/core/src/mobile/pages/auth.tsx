import { Button } from '@nota/component';
import { useNavigate } from 'react-router-dom';

export const Component = () => {
  const navigate = useNavigate();

  return (
    <div
      style={{
        alignItems: 'center',
        background: 'var(--affine-background-primary-color)',
        color: 'var(--affine-text-primary-color)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        justifyContent: 'center',
        minHeight: '100dvh',
        padding: '32px 24px',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 18, fontWeight: 600 }}>Authentication closed</div>
      <div
        style={{
          color: 'var(--affine-text-secondary-color)',
          fontSize: 14,
          marginBottom: 6,
        }}
      >
        Return to your Nota workspace to continue.
      </div>
      <Button
        variant="primary"
        onClick={() => navigate('/', { replace: true })}
      >
        Open Workspace
      </Button>
    </div>
  );
};
