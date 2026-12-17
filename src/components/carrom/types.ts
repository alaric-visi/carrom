export type CoinType = 'white' | 'black' | 'queen';

export interface CoinState {
    id: string;
    type: CoinType;
    position: [number, number, number];
    pocketed: boolean;
}

export interface StrikerState {
    position: [number, number, number];
    canShoot: boolean;
}

export interface GameState {
    currentPlayer: 1 | 2;
    player1Score: number;
    player2Score: number;
    player1Color: 'white' | 'black' | null;
    coins: CoinState[];
    striker: StrikerState;
    gamePhase: 'placement' | 'aiming' | 'shooting' | 'waiting';
    winner: 1 | 2 | null;
    queenCovered: boolean;
    queenPocketedBy: 1 | 2 | null; // Track who pocketed the queen (needs covering)
    pendingQueenCover: boolean; // Queen needs to be covered this turn
    lastMessage: string | null; // For showing game messages to players
}

export const BOARD_SIZE = 5;
export const COIN_RADIUS = 0.15;
export const STRIKER_RADIUS = 0.2;
export const POCKET_RADIUS = 0.25;
export const FRICTION = 0.98;
