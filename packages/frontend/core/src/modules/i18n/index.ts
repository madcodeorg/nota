import { type Framework } from '@nota/infra';

import { GlobalCache } from '../storage/providers/global';
import { I18nProvider } from './context';
import { I18n, type LanguageInfo } from './entities/i18n';
import { I18nService } from './services/i18n';

export function configureI18nModule(framework: Framework) {
  framework.service(I18nService).entity(I18n, [GlobalCache]);
}

export { I18n, I18nProvider, I18nService, type LanguageInfo };
