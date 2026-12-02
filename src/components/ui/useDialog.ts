'use client';

import { useEffect, useRef, type RefObject } from 'react';

const stack: HTMLElement[] = [];
const focusable = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex]:not([tabindex="-1"])';
let overflow = '';

export function useDialog(ref: RefObject<HTMLElement>, present: boolean, close: () => void) {
  const latestClose = useRef(close);
  latestClose.current = close;
  useEffect(() => {
    const panel = ref.current;
    if (!present || !panel) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!stack.length) { overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
    stack.push(panel);
    const overlay = panel.parentElement!;
    overlay.style.zIndex = String(100 + stack.length);
    const targets = () => Array.from(panel.querySelectorAll<HTMLElement>(focusable)).filter(el => el.getClientRects().length);
    (panel.querySelector<HTMLElement>('[data-initial-focus]') ?? targets()[0] ?? panel).focus({ preventScroll: true });
    const trapFocus = (event: FocusEvent) => {
      if (stack.at(-1) === panel && !panel.contains(event.target as Node)) (targets()[0] ?? panel).focus();
    };
    const key = (event: KeyboardEvent) => {
      if (stack.at(-1) !== panel) return;
      if (event.key === 'Escape' && (event.target as HTMLElement)?.closest('[role="menu"]')) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); latestClose.current(); return; }
      if (event.key !== 'Tab') return;
      const nodes = targets();
      const first = nodes[0] ?? panel;
      const last = nodes[nodes.length - 1] ?? panel;
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('focusin', trapFocus);
    window.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('focusin', trapFocus);
      window.removeEventListener('keydown', key, true);
      const wasTop = stack.at(-1) === panel;
      stack.splice(stack.indexOf(panel), 1);
      if (!stack.length) document.body.style.overflow = overflow;
      if (wasTop) (previous?.isConnected ? previous : stack.at(-1))?.focus({ preventScroll: true });
    };
  }, [present, ref]);
}
