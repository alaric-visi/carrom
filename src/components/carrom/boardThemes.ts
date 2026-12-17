export type BoardThemeName = 'classic' | 'royal' | 'midnight';

export interface BoardTheme {
    name: string;
    surface: string;
    frame: string;
    frameInner: string;
    frameCaps: string;
    frameCapsInner: string;
    lines: string;
    linesSecondary: string;
    accentPrimary: string;
    accentSecondary: string;
    centerRing: string;
    queenOuter: string;
    queenInner: string;
    pocketRim: string;
    pocketNet: string;
}

export const boardThemes: Record<BoardThemeName, BoardTheme> = {
    classic: {
        name: 'Classic',
        surface: '#e8d4a8',
        frame: '#3d1f0d',
        frameInner: '#2d1508',
        frameCaps: '#c9a227',
        frameCapsInner: '#e8c547',
        lines: '#1a0f0a',
        linesSecondary: '#3d2817',
        accentPrimary: '#8b0000',
        accentSecondary: '#c41e3a',
        centerRing: '#1a3d1a',
        queenOuter: '#8b0000',
        queenInner: '#c41e3a',
        pocketRim: '#c9a227',
        pocketNet: '#8b4513',
    },
    royal: {
        name: 'Royal Mahogany',
        surface: '#d4a574',
        frame: '#2d0a0a',
        frameInner: '#1a0505',
        frameCaps: '#d4af37',
        frameCapsInner: '#ffd700',
        lines: '#0a0505',
        linesSecondary: '#3d1a1a',
        accentPrimary: '#800020',
        accentSecondary: '#b22234',
        centerRing: '#1a1a3d',
        queenOuter: '#800020',
        queenInner: '#dc143c',
        pocketRim: '#d4af37',
        pocketNet: '#654321',
    },
    midnight: {
        name: 'Midnight Luxe',
        surface: '#1a1a2e',
        frame: '#0f0f1a',
        frameInner: '#080810',
        frameCaps: '#9d8858',
        frameCapsInner: '#c9b87c',
        lines: '#3d3d5c',
        linesSecondary: '#2a2a45',
        accentPrimary: '#6b21a8',
        accentSecondary: '#9333ea',
        centerRing: '#1e3a5f',
        queenOuter: '#6b21a8',
        queenInner: '#a855f7',
        pocketRim: '#9d8858',
        pocketNet: '#2d2d4a',
    },
};
