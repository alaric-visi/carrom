import { CoinState } from './types';

export const initialCoins = (): CoinState[] => {
    const coins: CoinState[] = [];
    const centerY = 0.1;

    coins.push({ id: 'queen', type: 'queen', position: [0, centerY, 0], pocketed: false });

    const innerRadius = 0.35;
    for (let i = 0; i < 6; i++) {
        const angle = (i * Math.PI * 2) / 6;
        const type = i % 2 === 0 ? 'white' : 'black';
        coins.push({
            id: `inner-${i}`,
            type,
            position: [Math.cos(angle) * innerRadius, centerY, Math.sin(angle) * innerRadius],
            pocketed: false
        });
    }

    const outerRadius = 0.7;
    for (let i = 0; i < 12; i++) {
        const angle = (i * Math.PI * 2) / 12 + Math.PI / 12;
        const type = i % 2 === 0 ? 'white' : 'black';
        coins.push({
            id: `outer-${i}`,
            type,
            position: [Math.cos(angle) * outerRadius, centerY, Math.sin(angle) * outerRadius],
            pocketed: false
        });
    }

    return coins;
};
