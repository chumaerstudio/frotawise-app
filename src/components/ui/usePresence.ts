'use client';

import { useEffect, useState } from 'react';

/** Keep the subtree mounted through its CSS exit, including a rapid reopen. */
export function usePresence(open: boolean, duration: number) {
  const [retained, setRetained] = useState(open);
  useEffect(() => {
    if (open) { setRetained(true); return; }
    if (!retained) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setRetained(false); return; }
    const timer = window.setTimeout(() => setRetained(false), duration);
    return () => clearTimeout(timer);
  }, [open, duration, retained]);
  return open || retained;
}
