import { useEffect, useState } from 'react';
import { updateKeyboardViewport, type KeyboardViewportState } from '../lib/keyboardViewport';

const NON_TEXT_INPUTS = new Set([
  'button', 'checkbox', 'color', 'date', 'datetime-local', 'file', 'hidden',
  'image', 'month', 'radio', 'range', 'reset', 'submit', 'time', 'week',
]);

function focusedTextEditor(): HTMLElement | null {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement)) return null;
  if (element instanceof HTMLInputElement) {
    return !element.disabled && !element.readOnly && !NON_TEXT_INPUTS.has(element.type) && element.inputMode !== 'none'
      ? element : null;
  }
  if (element instanceof HTMLTextAreaElement) {
    return !element.disabled && !element.readOnly && element.inputMode !== 'none' ? element : null;
  }
  return element.isContentEditable && element.inputMode !== 'none' ? element : null;
}

/** On mobile only, hide fixed application navigation while the keyboard occupies space.
 * Do not change the document's height: native SystemBars / the browser owns resizing. */
export function useKeyboardViewport(): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && /Macintosh/i.test(navigator.userAgent));
    if (!mobile) return;

    const viewport = window.visualViewport;
    let state: KeyboardViewportState | null = null;
    let frame = 0;
    let revealFrame = 0;

    function measure() {
      const editor = focusedTextEditor();
      const orientation = window.screen.orientation?.type ??
        (window.screen.width > window.screen.height ? 'landscape' : 'portrait');
      state = updateKeyboardViewport(state, {
        layoutHeight: window.innerHeight,
        visualHeight: viewport?.height ?? window.innerHeight,
        scale: viewport?.scale ?? 1,
        editing: editor !== null,
        mobile,
        orientation,
      });
      setVisible(state.visible);
      if (state.visible && editor) {
        cancelAnimationFrame(revealFrame);
        revealFrame = requestAnimationFrame(() => {
          if (focusedTextEditor() !== editor || !state?.visible) return;
          const rect = editor.getBoundingClientRect();
          const top = viewport?.offsetTop ?? 0;
          const bottom = top + (viewport?.height ?? window.innerHeight);
          if (rect.top < top || rect.bottom > bottom) {
            editor.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          }
        });
      }
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    }

    measure();
    window.addEventListener('resize', schedule);
    viewport?.addEventListener('resize', schedule);
    document.addEventListener('focusin', schedule);
    document.addEventListener('focusout', schedule);
    window.screen.orientation?.addEventListener('change', schedule);
    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(revealFrame);
      window.removeEventListener('resize', schedule);
      viewport?.removeEventListener('resize', schedule);
      document.removeEventListener('focusin', schedule);
      document.removeEventListener('focusout', schedule);
      window.screen.orientation?.removeEventListener('change', schedule);
    };
  }, []);

  return visible;
}
