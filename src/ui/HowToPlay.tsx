import type { ReactNode } from 'react';
import { t } from '../i18n/i18n';
import { Button } from './Button';
import { Dialog } from './Dialog';

const Section = ({ heading, children }: { heading: string; children: ReactNode }) => (
  <section className="mb-5">
    <h3 className="mb-2 text-sm font-bold uppercase tracking-wider">{heading}</h3>
    <div className="space-y-2 text-sm normal-case leading-relaxed">{children}</div>
  </section>
);

/** The rules and controls, for reading at any time. */
export const HowToPlay = ({ onClose }: { onClose: () => void }) => (
  <Dialog title={t('howTo.title')} onClose={onClose} width="wide">
    <Section heading={t('howTo.aimHeading')}>
      <p>{t('howTo.aim')}</p>
    </Section>
    <Section heading={t('howTo.shotHeading')}>
      <ol className="list-decimal ps-5 space-y-1">
        <li>{t('howTo.shotPlace')}</li>
        <li>{t('howTo.shotPull')}</li>
        <li>{t('howTo.shotRelease')}</li>
      </ol>
    </Section>
    <Section heading={t('howTo.keysHeading')}>
      <ul className="list-disc ps-5 space-y-1">
        <li>{t('howTo.keysPlace')}</li>
        <li>{t('howTo.keysAim')}</li>
        <li>{t('howTo.keysPower')}</li>
        <li>{t('howTo.keysShoot')}</li>
      </ul>
    </Section>
    <Section heading={t('howTo.queenHeading')}>
      <p>{t('howTo.queen')}</p>
    </Section>
    <Section heading={t('howTo.foulsHeading')}>
      <p>{t('howTo.fouls')}</p>
    </Section>
    <Section heading={t('howTo.rulesHeading')}>
      <p>{t('howTo.casual')}</p>
      <p>{t('howTo.standard')}</p>
    </Section>
    <div className="flex justify-end">
      <Button primary onClick={onClose}>
        {t('common.close')}
      </Button>
    </div>
  </Dialog>
);
