import { useCallback, useLayoutEffect, useRef } from 'react';

// One owner per setting. Cards come and go while their view stays mounted.
// @promise ASET-1
export function useSaveOrder() {
  const latest = useRef<symbol | null>(null);
  useLayoutEffect(() => () => { latest.current = null; }, []);

  return useCallback(() => {
    const attempt = Symbol();
    latest.current = attempt;
    return () => latest.current === attempt;
  }, []);
}
