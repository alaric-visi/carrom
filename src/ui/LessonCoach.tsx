import { useEffect, useState } from 'react';
import { t } from '../i18n/i18n';
import { gameStore, useGame } from '../state/gameStore';
import { Button } from './Button';
import { announce } from '../state/announcer';
import { LESSON_STEPS, lessonText, nextStep, type LessonStep } from './lesson';

/** Steps the player does; "done" isn't counted. */
const TOTAL = LESSON_STEPS.length - 1;

/**
 * The lesson's coach: one instruction at a time over a corner of the board,
 * moving on as the player does each thing. Each new instruction is read out.
 */
export const LessonCoach = ({
  onSkip,
  onPlayComputer,
  onFinish,
}: {
  onSkip: () => void;
  onPlayComputer: () => void;
  onFinish: () => void;
}) => {
  const [step, setStep] = useState<LessonStep>('slide');
  const key = useGame((state) => lessonText(step, state));

  useEffect(
    () =>
      gameStore.subscribe((state) => {
        setStep((current) => nextStep(current, state));
      }),
    [],
  );
  useEffect(() => {
    announce(t(key));
  }, [key]);

  const done = step === 'done';
  return (
    <aside
      aria-label={t('lesson.label')}
      className="lesson-coach pointer-events-auto absolute top-2 end-2 w-[min(18rem,60%)] p-3 border-2 border-primary dark:border-on-primary bg-white/95 dark:bg-black/90 text-primary dark:text-on-primary font-label-mono text-sm shadow-[4px_4px_0px_0px_rgba(0,0,0,0.6)]"
    >
      {!done && (
        <p className="mb-1 text-xs uppercase tracking-wider opacity-80">
          {t('lesson.step', { step: LESSON_STEPS.indexOf(step) + 1, total: TOTAL })}
        </p>
      )}
      <p className="normal-case leading-snug">{t(key)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {done ? (
          <>
            <Button primary onClick={onPlayComputer}>
              {t('lesson.playComputer')}
            </Button>
            <Button onClick={onFinish}>{t('lesson.keepPractising')}</Button>
          </>
        ) : (
          <Button onClick={onSkip}>{t('lesson.skip')}</Button>
        )}
      </div>
    </aside>
  );
};
