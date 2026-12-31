import { Button } from '@nota/component';
import { WorkbenchService } from '@nota/core/modules/workbench';
import { useServiceOptional } from '@nota/infra';

export const Component = () => {
  const workbench = useServiceOptional(WorkbenchService)?.workbench;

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
      <div style={{ fontSize: 18, fontWeight: 600 }}>Page not found</div>
      <div
        style={{
          color: 'var(--affine-text-secondary-color)',
          fontSize: 14,
          marginBottom: 6,
        }}
      >
        This route does not exist in this workspace.
      </div>
      {workbench ? (
        <Button variant="primary" onClick={() => workbench.open('/home')}>
          Back to Home
        </Button>
      ) : null}
    </div>
  );
};
