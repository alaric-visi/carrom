import { useId } from 'react';

/** One question with a row of options, as radio buttons styled like the game's buttons. */
export function Choice<T>({
  legend,
  options,
  value,
  onChange,
  help,
}: {
  legend: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** A line under the options, read out with the question. */
  help?: string;
}) {
  const name = useId();
  const helpId = useId();
  return (
    <fieldset className="mb-4" aria-describedby={help ? helpId : undefined}>
      <legend className="mb-2 text-sm uppercase tracking-wider opacity-80">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.label}
            className="cursor-pointer min-h-11 inline-flex items-center px-3 py-2 text-sm uppercase border border-primary/60 dark:border-on-primary/60 has-[:checked]:bg-primary has-[:checked]:text-on-primary dark:has-[:checked]:bg-on-primary dark:has-[:checked]:text-primary has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-offset-2"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={option.value === value}
              onChange={() => {
                onChange(option.value);
              }}
            />
            {option.label}
          </label>
        ))}
      </div>
      {help && (
        <p id={helpId} className="mt-2 text-sm normal-case opacity-80">
          {help}
        </p>
      )}
    </fieldset>
  );
}
