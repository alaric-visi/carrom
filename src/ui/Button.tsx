import type { ComponentProps } from 'react';

const BASE =
  'min-h-11 min-w-11 px-4 py-2 font-label-mono text-sm uppercase transition-colors cursor-pointer border shadow-[2px_2px_0px_0px_rgba(0,0,0,0.8)] dark:shadow-[2px_2px_0px_0px_rgba(255,255,255,0.3)] hover:shadow-none hover:translate-x-[2px] hover:translate-y-[2px] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-current disabled:opacity-50 disabled:cursor-not-allowed';
const PLAIN =
  'bg-transparent text-primary border-primary hover:bg-primary hover:text-on-primary dark:text-on-primary dark:border-on-primary dark:hover:bg-on-primary dark:hover:text-primary';
const PRIMARY =
  'bg-primary text-on-primary border-primary hover:bg-transparent hover:text-primary dark:bg-on-primary dark:text-primary dark:border-on-primary dark:hover:bg-transparent dark:hover:text-on-primary';

/** The one button style used across the game; `primary` fills it, for the main action on a screen. */
export const Button = ({
  className,
  primary = false,
  ...props
}: ComponentProps<'button'> & { primary?: boolean }) => (
  <button
    type="button"
    className={[BASE, primary ? PRIMARY : PLAIN, className].filter(Boolean).join(' ')}
    {...props}
  />
);
