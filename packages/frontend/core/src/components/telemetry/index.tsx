import { startUsageReporting, tracker } from '@nota/track';
import { useEffect } from 'react';

export function Telemetry() {
  useEffect(() => {
    // An older enableTelemetry preference is never consent to feature counts.
    tracker.opt_out_tracking();
    return startUsageReporting();
  }, []);

  return null;
}
