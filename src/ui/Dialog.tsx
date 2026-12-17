import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

const PANEL =
  'm-auto max-h-[90dvh] overflow-y-auto p-6 font-label-mono text-primary dark:text-on-primary bg-white dark:bg-black border border-primary dark:border-on-primary shadow-[8px_8px_0px_0px_rgba(0,0,0,0.8)] dark:shadow-[8px_8px_0px_0px_rgba(255,255,255,0.1)] backdrop:bg-black/60 backdrop:backdrop-blur-sm';
const WIDTH = { normal: 'w-[min(92vw,28rem)]', wide: 'w-[min(94vw,36rem)]' } as const;

/**
 * A modal dialog on the native <dialog> element: it opens when shown, keeps
 * focus inside, gives focus back where it came from when it closes, and
 * Escape calls onClose. Without onClose (the title screen) Escape does nothing.
 * Dialogs opened from inside another stack on top of it.
 */
export const Dialog = ({
  title,
  onClose,
  children,
  width = 'normal',
  heading,
}: {
  title: string;
  onClose?: () => void;
  children: ReactNode;
  width?: keyof typeof WIDTH;
  /** Replaces the standard heading, keeping `title` as the dialog's name. */
  heading?: ReactNode;
}) => {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  // A layout effect, so it closes while still on the page: focus then goes
  // back where it came from instead of falling to the page itself.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const opener = document.activeElement;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      dialog?.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className={`${PANEL} ${WIDTH[width]}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onClose={(event) => {
        // Closed by the browser itself rather than by us (still open means
        // it was shown again straight away, as React's development checks do).
        if (!event.currentTarget.open) onClose?.();
      }}
    >
      {heading ?? (
        <h2 id={titleId} className="text-lg font-bold uppercase tracking-widest mb-5">
          {title}
        </h2>
      )}
      {heading && (
        <span id={titleId} className="sr-only">
          {title}
        </span>
      )}
      {children}
    </dialog>
  );
};

/** A column of full-width buttons, as in the title screen and pause menu. */
export const Stack = ({ children, label }: { children: ReactNode; label?: string }) => (
  <div role="group" aria-label={label} className="flex flex-col gap-3 [&>button]:w-full">
    {children}
  </div>
);
