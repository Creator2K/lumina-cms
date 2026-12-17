import { useSyncExternalStore } from 'react';

function queryHook(query: string) {
  const media = window.matchMedia(query);
  const subscribe = (change: () => void) => {
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  };
  return () => useSyncExternalStore(subscribe, () => media.matches);
}

export const usePhone = queryHook('(max-width: 760px)');
export const useCompact = queryHook('(max-width: 1100px)');
