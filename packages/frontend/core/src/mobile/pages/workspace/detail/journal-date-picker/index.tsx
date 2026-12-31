import {
  type HTMLAttributes,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { JournalDatePickerContext } from './context';
import { ResizeViewport } from './viewport';

export interface JournalDatePickerProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'onChange'
> {
  date: string;
  onChange: (date: string) => void;
  withDotDates: Set<string | null | undefined>;
}
export const JournalDatePicker = ({
  date: selected,
  onChange,
  withDotDates,
  ...attrs
}: JournalDatePickerProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [cursor, setCursor] = useState(selected);
  const [width, setWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 390
  );

  // should update cursor when selected modified outside
  useEffect(() => {
    setCursor(selected);
  }, [selected]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const next = el.clientWidth;
      if (next > 0) setWidth(next);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const onSelect = useCallback(
    (date: string) => {
      setCursor(date);
      onChange(date);
    },
    [onChange]
  );
  const journalDatePickerContextValue = useMemo(
    () => ({
      selected,
      onSelect,
      cursor,
      setCursor,
      width,
      withDotDates,
    }),
    [cursor, onSelect, selected, width, withDotDates]
  );

  return (
    <div ref={containerRef} style={{ width: '100%' }}>
      <JournalDatePickerContext.Provider value={journalDatePickerContextValue}>
        <ResizeViewport {...attrs} />
      </JournalDatePickerContext.Provider>
    </div>
  );
};
