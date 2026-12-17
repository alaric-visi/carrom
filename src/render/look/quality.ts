import { createContext, useContext } from 'react';
import { TIERS, type TierSettings } from '../quality';

/** The current quality tier's settings, for parts that look different on lower tiers. */
export const QualityContext = createContext<TierSettings>(TIERS.high);
export const useQuality = () => useContext(QualityContext);
