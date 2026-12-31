import type { ColorScheme } from '@blocksuite/affine/model';
import { Entity, LiveData } from '@nota/infra';
import { type Signal, signal } from '@preact/signals-core';

export class AppTheme extends Entity {
  theme$ = new LiveData<string | undefined>(undefined);

  themeSignal: Signal<ColorScheme>;

  constructor() {
    super();
    const themeSignal = signal<ColorScheme>('light' as ColorScheme);
    const sub = this.theme$.subscribe(theme => {
      themeSignal.value = (theme === 'dark' ? 'dark' : 'light') as ColorScheme;
    });
    this.themeSignal = themeSignal;
    this.disposables.push(() => sub.unsubscribe());
  }
}
