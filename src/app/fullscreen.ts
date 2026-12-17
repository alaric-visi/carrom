import { useEffect, useState, type RefObject } from 'react';

/** Older Safari only has the webkit-prefixed Fullscreen API. */
interface PrefixedFullscreenElement {
  requestFullscreen?: () => Promise<void>;
  webkitRequestFullscreen?: () => void;
}

interface PrefixedFullscreenDocument {
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
}

const fullscreenDocument = (): PrefixedFullscreenDocument => document;

const isFullscreenActive = (): boolean => {
  const doc = fullscreenDocument();
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement);
};

/** Whether `element` fills the screen, and a toggle for it. */
export function useFullscreen(element: RefObject<HTMLElement | null>): [boolean, () => void] {
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const update = () => setIsFullscreen(isFullscreenActive());
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
    };
  }, []);

  const toggle = () => {
    const el: PrefixedFullscreenElement | null = element.current;
    if (!el) return;
    const doc = fullscreenDocument();
    // A refused request needs no handling: the fullscreenchange listener keeps
    // the button label in step with whatever the browser ends up doing.
    if (!isFullscreenActive()) {
      if (el.requestFullscreen) el.requestFullscreen().catch(() => undefined);
      else el.webkitRequestFullscreen?.();
    } else if (doc.exitFullscreen) {
      doc.exitFullscreen().catch(() => undefined);
    } else {
      doc.webkitExitFullscreen?.();
    }
  };

  return [isFullscreen, toggle];
}
