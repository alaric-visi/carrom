import { useRef, useEffect } from 'react';
import { Mesh, Vector3 } from 'three';
import { useFrame } from '@react-three/fiber';
import { CoinType, COIN_RADIUS, POCKET_RADIUS, BOARD_SIZE, FRICTION } from './types';

interface CoinProps {
    id: string;
    type: CoinType;
    position: [number, number, number];
    velocity: React.MutableRefObject<{ [key: string]: Vector3 }>;
    onPocketed: (id: string) => void;
    pocketed: boolean;
}

const COIN_COLORS: Record<CoinType, string> = {
    white: '#f5f0e6',
    black: '#1a1a1a',
    queen: '#c41e3a',
};

export const Coin = ({ id, type, position, velocity, onPocketed, pocketed }: CoinProps) => {
    const meshRef = useRef<Mesh>(null);
    const coinHeight = 0.08;

    useEffect(() => {
        if (!velocity.current[id]) {
            velocity.current[id] = new Vector3(0, 0, 0);
        }
    }, [id, velocity]);

    useFrame(() => {
        if (!meshRef.current || pocketed) return;

        const vel = velocity.current[id];
        if (!vel) return;

        // Apply velocity
        meshRef.current.position.x += vel.x;
        meshRef.current.position.z += vel.z;

        // Apply friction
        vel.x *= FRICTION;
        vel.z *= FRICTION;

        // Stop if very slow
        if (Math.abs(vel.x) < 0.001) vel.x = 0;
        if (Math.abs(vel.z) < 0.001) vel.z = 0;

        // Wall collisions
        const halfBoard = BOARD_SIZE / 2 - 0.3;
        if (meshRef.current.position.x < -halfBoard) {
            meshRef.current.position.x = -halfBoard;
            vel.x = -vel.x * 0.7;
        }
        if (meshRef.current.position.x > halfBoard) {
            meshRef.current.position.x = halfBoard;
            vel.x = -vel.x * 0.7;
        }
        if (meshRef.current.position.z < -halfBoard) {
            meshRef.current.position.z = -halfBoard;
            vel.z = -vel.z * 0.7;
        }
        if (meshRef.current.position.z > halfBoard) {
            meshRef.current.position.z = halfBoard;
            vel.z = -vel.z * 0.7;
        }

        // Check pocket collision
        const pockets = [
            [-BOARD_SIZE / 2 + 0.1, -BOARD_SIZE / 2 + 0.1],
            [BOARD_SIZE / 2 - 0.1, -BOARD_SIZE / 2 + 0.1],
            [-BOARD_SIZE / 2 + 0.1, BOARD_SIZE / 2 - 0.1],
            [BOARD_SIZE / 2 - 0.1, BOARD_SIZE / 2 - 0.1],
        ];

        for (const [px, pz] of pockets) {
            const dx = meshRef.current.position.x - px;
            const dz = meshRef.current.position.z - pz;
            const dist = Math.sqrt(dx * dx + dz * dz);

            if (dist < POCKET_RADIUS) {
                onPocketed(id);
                return;
            }
        }
    });

    if (pocketed) return null;

    return (
        <mesh ref={meshRef} position={position} castShadow>
            <cylinderGeometry args={[COIN_RADIUS, COIN_RADIUS, coinHeight, 32]} />
            <meshStandardMaterial
                color={COIN_COLORS[type]}
                roughness={0.2}
                metalness={type === 'queen' ? 0.3 : 0.1}
            />
        </mesh>
    );
};
