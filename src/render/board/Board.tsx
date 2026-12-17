import { Merged } from '../Merged';
import { useQuality } from '../look/quality';
import { boardThemes, type BoardThemeName } from '../themes';
import { ArrowMarkings } from './ArrowMarkings';
import { Baselines } from './Baselines';
import { CentreMarkings } from './CentreMarkings';
import { CornerMarkings } from './CornerMarkings';
import { Frame } from './Frame';
import { PocketRims } from './Pockets';
import { Pouches } from './Pouches';
import { Surface } from './Surface';

/**
 * The carrom board. Parts are drawn in a fixed order because many markings lie
 * in the same plane; the order decides which one shows where they overlap.
 * It's static, so it's merged into a handful of draw calls.
 */
export const Board = ({ themeName }: { themeName: BoardThemeName }) => {
  const theme = boardThemes[themeName];
  const { lacquer, reflections, textureSize } = useQuality();
  const version = [themeName, lacquer, reflections, textureSize].join(':');
  return (
    <>
      <Merged version={version}>
        <Surface theme={theme} />
        <PocketRims theme={theme} />
        <CentreMarkings theme={theme} />
        <ArrowMarkings theme={theme} />
        <Baselines theme={theme} />
        <CornerMarkings theme={theme} />
        <Frame theme={theme} />
      </Merged>
      <Pouches theme={theme} />
    </>
  );
};
