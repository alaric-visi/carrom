import { useId } from 'react';
import { t, type MessageKey } from '../i18n/i18n';
import {
  AIM_ASSISTS,
  BOARD_THEMES,
  CAMERA_MODES,
  HANDS,
  MOTION_CHOICES,
  QUALITY_CHOICES,
  UI_THEMES,
  setPreferences,
  usePreferences,
} from '../state/preferences';
import { Button } from './Button';
import { Choice } from './Choice';
import { Dialog } from './Dialog';

/** Options for a Choice, labelled from the catalogue as `<prefix>.<value>`. */
const labelled = <T extends string>(prefix: string, values: readonly T[]) =>
  values.map((value) => ({ value, label: t(`${prefix}.${value}` as MessageKey) }));

const ON_OFF = () => [
  { value: true, label: t('common.on') },
  { value: false, label: t('common.off') },
];

/** Everything about how the game looks, sounds and plays. Changes apply at once and are saved. */
/** `canReport`: this build has a server to send error reports to, so the switch for them shows. */
export const SettingsDialog = ({
  onClose,
  canReport = false,
}: {
  onClose: () => void;
  canReport?: boolean;
}) => {
  const preferences = usePreferences((current) => current);
  const volumeId = useId();

  return (
    <Dialog title={t('settings.title')} onClose={onClose} width="wide">
      <Choice
        legend={t('settings.sound')}
        options={ON_OFF()}
        value={preferences.sound}
        onChange={(sound) => {
          setPreferences({ sound });
        }}
      />
      <div className="mb-4 -mt-1">
        <label
          htmlFor={volumeId}
          className="block mb-2 text-sm uppercase tracking-wider opacity-80"
        >
          {t('settings.volume')}
        </label>
        <input
          id={volumeId}
          type="range"
          className="w-full max-w-xs accent-current min-h-11"
          min={0}
          max={100}
          step={5}
          disabled={!preferences.sound}
          value={Math.round(preferences.volume * 100)}
          aria-valuetext={`${String(Math.round(preferences.volume * 100))}%`}
          onChange={(event) => {
            setPreferences({ volume: Number(event.target.value) / 100 });
          }}
        />
      </div>
      <Choice
        legend={t('settings.haptics')}
        options={ON_OFF()}
        value={preferences.haptics}
        onChange={(haptics) => {
          setPreferences({ haptics });
        }}
        help={t('settings.hapticsHelp')}
      />
      <Choice
        legend={t('settings.aim')}
        options={labelled('aim', AIM_ASSISTS)}
        value={preferences.aimAssist}
        onChange={(aimAssist) => {
          setPreferences({ aimAssist });
        }}
        help={t('settings.aimHelp')}
      />
      <Choice
        legend={t('settings.board')}
        options={labelled('theme', BOARD_THEMES)}
        value={preferences.boardTheme}
        onChange={(boardTheme) => {
          setPreferences({ boardTheme });
        }}
      />
      <Choice
        legend={t('settings.uiTheme')}
        options={labelled('uiTheme', UI_THEMES)}
        value={preferences.uiTheme}
        onChange={(uiTheme) => {
          setPreferences({ uiTheme });
        }}
      />
      <Choice
        legend={t('settings.quality')}
        options={labelled('quality', QUALITY_CHOICES)}
        value={preferences.quality}
        onChange={(quality) => {
          setPreferences({ quality });
        }}
        help={t('settings.qualityHelp')}
      />
      <Choice
        legend={t('settings.camera')}
        options={labelled('camera', CAMERA_MODES)}
        value={preferences.camera}
        onChange={(camera) => {
          setPreferences({ camera });
        }}
      />
      <Choice
        legend={t('settings.motion')}
        options={labelled('motion', MOTION_CHOICES)}
        value={preferences.motion}
        onChange={(motion) => {
          setPreferences({ motion });
        }}
        help={t('settings.motionHelp')}
      />
      <Choice
        legend={t('settings.hand')}
        options={labelled('hand', HANDS)}
        value={preferences.hand}
        onChange={(hand) => {
          setPreferences({ hand });
        }}
      />
      {canReport && (
        <Choice
          legend={t('settings.errorReports')}
          options={ON_OFF()}
          value={preferences.errorReports}
          onChange={(errorReports) => {
            setPreferences({ errorReports });
          }}
          help={t('settings.errorReportsHelp')}
        />
      )}
      <div className="mt-6 flex justify-end">
        <Button primary onClick={onClose}>
          {t('common.close')}
        </Button>
      </div>
    </Dialog>
  );
};
