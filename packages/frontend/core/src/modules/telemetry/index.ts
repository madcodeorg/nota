import { type Framework } from '@nota/infra';

import { WorkspaceScope } from '../workspace';
import { TelemetryService } from './services/telemetry';

export function configureTelemetryModule(framework: Framework) {
  framework.scope(WorkspaceScope).service(TelemetryService);
}
