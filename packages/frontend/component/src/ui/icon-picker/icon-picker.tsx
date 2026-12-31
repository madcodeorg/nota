import { cssVarV2 } from '@toeverything/theme/v2';
import clsx from 'clsx';
import { type HTMLAttributes, lazy, Suspense, useState } from 'react';

import { Button } from '../button';
import { Loading } from '../loading';
import { RadioGroup, type RadioItem } from '../radio';
import * as styles from './icon-picker.css';
import { type IconData, IconType } from './type';

const EmojiPicker = lazy(() =>
  import('./picker/emoji/emoji-picker').then(m => ({
    default: m.EmojiPicker,
  }))
);

const NotaIconPicker = lazy(() =>
  import('./picker/nota-icon/nota-icon-picker').then(m => ({
    default: m.NotaIconPicker,
  }))
);

const panels: Array<RadioItem> = [
  { value: 'Emoji', className: styles.headerNavItem },
  { value: 'Icons', className: styles.headerNavItem },
];

export const IconPicker = ({
  className,
  style,
  onSelect,
}: Omit<HTMLAttributes<HTMLDivElement>, 'onSelect'> & {
  onSelect?: (data?: IconData) => void;
}) => {
  const [activePanel, setActivePanel] = useState<string>('Emoji');

  return (
    <div className={clsx(styles.container, className)} style={{ ...style }}>
      <header className={styles.header}>
        <div className={styles.headerContent}>
          {/* Nav */}
          <RadioGroup
            items={panels}
            value={activePanel}
            onChange={setActivePanel}
            gap={12}
            padding={0}
            borderRadius={4}
            className={styles.headerNav}
            indicatorStyle={{
              backgroundColor: cssVarV2.button.primary,
              height: 2,
              bottom: -6,
              top: 'unset',
            }}
          />

          {/* Remove */}
          <Button
            variant="plain"
            style={{ color: cssVarV2.text.secondary, fontWeight: 500 }}
            onClick={() => onSelect?.()}
          >
            Remove
          </Button>
        </div>
      </header>
      <main className={styles.main}>
        <Suspense fallback={<Loading />}>
          {activePanel === 'Emoji' ? (
            <EmojiPicker
              onSelect={emoji => {
                onSelect?.({ type: IconType.Emoji, unicode: emoji });
              }}
            />
          ) : activePanel === 'Icons' ? (
            <NotaIconPicker
              onSelect={(icon, color) => {
                onSelect?.({ type: IconType.NotaIcon, name: icon, color });
              }}
            />
          ) : null}
        </Suspense>
      </main>
    </div>
  );
};
