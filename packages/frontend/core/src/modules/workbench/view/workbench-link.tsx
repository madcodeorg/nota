import { useDraggable } from '@nota/component';
import { useAsyncCallback } from '@nota/core/components/hooks/nota-async-hooks';
import { DocsService } from '@nota/core/modules/doc';
import type { AffineDNDData, AffineDNDEntity } from '@nota/core/types/dnd';
import { inferOpenMode as inferOpenAt } from '@nota/core/utils';
import { useLiveData, useServiceOptional, useServices } from '@nota/infra';
import { type To } from 'history';
import {
  forwardRef,
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from 'react';

import { resolveRouteLinkMeta } from '../../navigation/utils';
import { WorkbenchService } from '../services/workbench';

export type WorkbenchLinkProps = React.PropsWithChildren<
  {
    to: To;
    onClick?: (e: MouseEvent) => void;
    replaceHistory?: boolean;
  } & React.HTMLProps<HTMLAnchorElement>
>;

function resolveToEntity(
  to: To,
  basename: string
): AffineDNDEntity | undefined {
  const link =
    basename +
    (typeof to === 'string' ? to : `${to.pathname}${to.search}${to.hash}`);
  const info = resolveRouteLinkMeta(link);

  if (info?.moduleName === 'doc') {
    return {
      type: 'doc',
      id: info.docId,
    };
  } else if (info?.moduleName === 'collection') {
    return {
      type: 'collection',
      id: info.subModuleName,
    };
  } else if (info?.moduleName === 'tag') {
    return {
      type: 'tag',
      id: info.subModuleName,
    };
  }

  return undefined;
}

const PRELOAD_HOVER_DELAY_MS = 35;

export const WorkbenchLink = forwardRef<HTMLAnchorElement, WorkbenchLinkProps>(
  function WorkbenchLink(
    {
      to,
      onClick,
      onPointerEnter,
      onPointerLeave,
      onFocus,
      draggable = true,
      replaceHistory,
      ...other
    },
    ref
  ) {
    const { workbenchService } = useServices({
      WorkbenchService,
    });
    const docsService = useServiceOptional(DocsService);
    const workbench = workbenchService.workbench;
    const basename = useLiveData(workbench.basename$);
    const stringTo =
      typeof to === 'string' ? to : `${to.pathname}${to.search}${to.hash}`;
    const link = basename + stringTo;
    const entity = useMemo(() => resolveToEntity(to, basename), [to, basename]);
    const preloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const cancelPreload = useCallback(() => {
      if (preloadTimerRef.current !== null) {
        clearTimeout(preloadTimerRef.current);
        preloadTimerRef.current = null;
      }
    }, []);

    useEffect(() => cancelPreload, [cancelPreload]);

    const schedulePreload = useCallback(() => {
      if (!docsService || entity?.type !== 'doc') {
        return;
      }
      cancelPreload();
      preloadTimerRef.current = setTimeout(() => {
        preloadTimerRef.current = null;
        docsService.preloadDoc(entity.id);
      }, PRELOAD_HOVER_DELAY_MS);
    }, [cancelPreload, docsService, entity]);

    const handlePointerEnter = useCallback(
      (event: React.PointerEvent<HTMLAnchorElement>) => {
        schedulePreload();
        onPointerEnter?.(event);
      },
      [onPointerEnter, schedulePreload]
    );

    const handlePointerLeave = useCallback(
      (event: React.PointerEvent<HTMLAnchorElement>) => {
        cancelPreload();
        onPointerLeave?.(event);
      },
      [cancelPreload, onPointerLeave]
    );

    const handleFocus = useCallback(
      (event: React.FocusEvent<HTMLAnchorElement>) => {
        if (docsService && entity?.type === 'doc') {
          docsService.preloadDoc(entity.id);
        }
        onFocus?.(event);
      },
      [docsService, entity, onFocus]
    );

    const handleClick = useAsyncCallback(
      async (event: React.MouseEvent<HTMLAnchorElement>) => {
        // a trick to prevent click from modal overlay propagation
        if (!event.currentTarget.contains(event.target as Node)) {
          return;
        }

        cancelPreload();
        onClick?.(event);
        if (event.defaultPrevented) {
          return;
        }
        if (event.button !== 0 && event.button !== 1) {
          return;
        }
        const at = inferOpenAt(event);
        workbench.open(to, { at, replaceHistory, show: false });
        event.preventDefault();
        event.stopPropagation();
      },
      [cancelPreload, onClick, replaceHistory, to, workbench]
    );

    const { dragRef } = useDraggable<AffineDNDData>(() => {
      return {
        data: {
          entity,
          from: {
            at: 'workbench:link',
            to: stringTo,
          },
        },
        canDrag:
          typeof draggable === 'boolean' ? draggable : draggable === 'true',
      };
    }, [entity, stringTo, draggable]);

    return (
      <a
        {...other}
        ref={node => {
          dragRef.current = node;
          if (typeof ref === 'function') {
            ref(node);
          } else if (ref) {
            ref.current = node;
          }
        }}
        href={link}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={handleFocus}
        onClick={handleClick}
        onAuxClick={handleClick}
      />
    );
  }
);
