import { OnEvent, Service } from '@nota/infra';
import { countFeature } from '@nota/track';

import { DocCreated } from '../../doc/events';
import type { DocCreateOptions } from '../../doc/types';

@OnEvent(DocCreated, service => service.onDocCreated)
export class TelemetryService extends Service {
  onDocCreated({ docCreateOptions }: { docCreateOptions: DocCreateOptions }) {
    // Ignore templates, preassigned documents and uninitialized import targets.
    const { id, isTemplate, skipInit } = docCreateOptions;
    if (!id && !isTemplate && !skipInit) {
      countFeature('note_created');
    }
  }
}
