import { useRef, useState, useCallback, useEffect, type ElementRef } from 'react';
import { Canvas, useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera } from '@react-three/drei';
import { Vector3, Mesh, MathUtils } from 'three';
import { CarromBoard } from './CarromBoard';
import { GameState, CoinState, CoinType, COIN_RADIUS, STRIKER_RADIUS, BOARD_SIZE, POCKET_RADIUS, FRICTION } from './types';
import { BoardThemeName } from './boardThemes';
import { useGameSounds } from '../../hooks/carrom/useGameSounds';

const getCoinColor = (coinType: CoinType, theme: BoardThemeName): string => {
    if (coinType === 'white') return '#f5f0e6';
    if (coinType === 'queen') return '#c41e3a';
    // Black coins: light blue on midnight, black on other themes
    return theme === 'midnight' ? '#7dd3fc' : '#1a1a1a';
};

interface PhysicsObject {
    id: string;
    position: Vector3;
    velocity: Vector3;
    radius: number;
    type: 'coin' | 'striker';
    coinType?: CoinType;
    pocketed: boolean;
}

const createInitialObjects = (coins: CoinState[], currentPlayer: 1 | 2): PhysicsObject[] => {
    const baselineZ = currentPlayer === 1 ? 1.8 : -1.8;

    const coinObjects: PhysicsObject[] = coins.map(coin => ({
        id: coin.id,
        position: new Vector3(coin.position[0], coin.position[1], coin.position[2]),
        velocity: new Vector3(0, 0, 0),
        radius: COIN_RADIUS,
        type: 'coin' as const,
        coinType: coin.type,
        pocketed: coin.pocketed
    }));

    const strikerObj: PhysicsObject = {
        id: 'striker',
        position: new Vector3(0, 0.12, baselineZ),
        velocity: new Vector3(0, 0, 0),
        radius: STRIKER_RADIUS,
        type: 'striker',
        pocketed: false
    };

    return [...coinObjects, strikerObj];
};

// Physics-enabled coin component
const PhysicsCoin = ({ obj, theme }: { obj: PhysicsObject; theme: BoardThemeName }) => {
    const meshRef = useRef<Mesh>(null);

    useFrame(() => {
        if (meshRef.current && !obj.pocketed) {
            meshRef.current.position.copy(obj.position);
        }
    });

    if (obj.pocketed) return null;

    const coinType = obj.coinType || 'white';
    const mainColor = getCoinColor(coinType, theme);
    // Rim color - lighter for visibility on dark boards
    const rimColor = coinType === 'black'
        ? (theme === 'midnight' ? '#5eaed4' : '#4a4a4a')
        : coinType === 'queen' ? '#8b0000' : '#d4cfc0';

    return (
        <group>
            {/* Main coin body */}
            <mesh ref={meshRef} position={[obj.position.x, obj.position.y, obj.position.z]} castShadow>
                <cylinderGeometry args={[obj.radius, obj.radius, 0.08, 32]} />
                <meshStandardMaterial
                    color={mainColor}
                    roughness={0.2}
                    metalness={coinType === 'queen' ? 0.3 : 0.1}
                />
            </mesh>
            {/* Rim/edge ring for visibility */}
            <mesh position={[obj.position.x, obj.position.y, obj.position.z]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <torusGeometry args={[obj.radius - 0.005, 0.012, 8, 32]} />
                <meshStandardMaterial
                    color={rimColor}
                    roughness={0.3}
                    metalness={0.2}
                />
            </mesh>
        </group>
    );
};

// Physics-enabled striker component
const PhysicsStriker = ({
    obj,
    isDragging,
    aimDirection
}: {
    obj: PhysicsObject;
    isDragging: boolean;
    aimDirection: Vector3 | null;
}) => {
    const meshRef = useRef<Mesh>(null);

    useFrame(() => {
        if (meshRef.current) {
            meshRef.current.position.copy(obj.position);
        }
    });

    // Generate trajectory points
    const trajectoryPoints = isDragging && aimDirection ? (() => {
        const points: [number, number, number][] = [];
        const numPoints = 12;
        const maxLength = Math.min(aimDirection.length() * 1.5, 4);
        const direction = aimDirection.clone().normalize();

        for (let i = 1; i <= numPoints; i++) {
            const t = (i / numPoints) * maxLength;
            points.push([
                obj.position.x + direction.x * t,
                0.15,
                obj.position.z + direction.z * t
            ]);
        }
        return points;
    })() : [];

    return (
        <group>
            <mesh ref={meshRef} position={[obj.position.x, obj.position.y, obj.position.z]} castShadow>
                <cylinderGeometry args={[STRIKER_RADIUS, STRIKER_RADIUS, 0.1, 32]} />
                <meshStandardMaterial color="#d4af37" roughness={0.1} metalness={0.6} />
            </mesh>

            {/* Trajectory preview line */}
            {isDragging && aimDirection && trajectoryPoints.map((point, i) => (
                <mesh key={i} position={point}>
                    <sphereGeometry args={[0.04 - i * 0.002, 8, 8]} />
                    <meshStandardMaterial
                        color="#ff6b35"
                        emissive="#ff6b35"
                        emissiveIntensity={0.8 - i * 0.05}
                        transparent
                        opacity={1 - i * 0.07}
                    />
                </mesh>
            ))}

            {/* Arrow head at end of trajectory */}
            {isDragging && aimDirection && trajectoryPoints.length > 0 && (
                <mesh position={trajectoryPoints[trajectoryPoints.length - 1]}>
                    <coneGeometry args={[0.08, 0.15, 8]} />
                    <meshStandardMaterial
                        color="#ff6b35"
                        emissive="#ff6b35"
                        emissiveIntensity={0.5}
                        transparent
                        opacity={0.6}
                    />
                </mesh>
            )}
        </group>
    );
};

interface GameSceneProps {
    gameState: GameState;
    setGameState: React.Dispatch<React.SetStateAction<GameState>>;
    onPowerChange?: (power: number, isAiming: boolean) => void;
    sounds: ReturnType<typeof useGameSounds>;
    boardTheme: BoardThemeName;
}

// Camera animation component
const CameraController = ({ currentPlayer }: { currentPlayer: 1 | 2 }) => {
    const { camera } = useThree();
    const targetAngle = useRef(currentPlayer === 1 ? 0 : Math.PI);
    const currentAngle = useRef(currentPlayer === 1 ? 0 : Math.PI);

    useEffect(() => {
        targetAngle.current = currentPlayer === 1 ? 0 : Math.PI;
    }, [currentPlayer]);

    useFrame(() => {
        // Smoothly interpolate to target angle
        currentAngle.current = MathUtils.lerp(currentAngle.current, targetAngle.current, 0.05);

        const radius = 5.5; // Distance from center
        const height = 4.4;
        const x = Math.sin(currentAngle.current) * radius * 0.6;
        const z = Math.cos(currentAngle.current) * radius * 0.6;

        camera.position.set(x, height, z);
        camera.lookAt(0, -0.8, 0);
    });

    return null;
};

const GameContent = ({ gameState, setGameState, onPowerChange, sounds, boardTheme }: GameSceneProps) => {
    const [dragMode, setDragMode] = useState<'none' | 'undecided' | 'positioning' | 'aiming'>('none');
    const [dragStart, setDragStart] = useState<{ x: number; z: number; strikerX: number } | null>(null);
    const [aimDirection, setAimDirection] = useState<Vector3 | null>(null);
    const [pocketedThisTurn, setPocketedThisTurn] = useState<string[]>([]);
    const [queenPocketedThisTurn, setQueenPocketedThisTurn] = useState(false);
    const objectsRef = useRef<PhysicsObject[]>(createInitialObjects(gameState.coins, gameState.currentPlayer));
    const orbitControlsRef = useRef<ElementRef<typeof OrbitControls>>(null);
    const lastPlayerRef = useRef(gameState.currentPlayer);
    const [, forceUpdate] = useState(0);

    // Reset striker position when turn changes (but keep coins where they are)
    useEffect(() => {
        if (lastPlayerRef.current === gameState.currentPlayer) return;

        lastPlayerRef.current = gameState.currentPlayer;
        const baselineZ = gameState.currentPlayer === 1 ? 1.8 : -1.8;

        const striker = objectsRef.current.find(o => o.id === 'striker');
        if (striker) {
            striker.position.set(0, 0.12, baselineZ);
            striker.velocity.set(0, 0, 0);
            striker.pocketed = false;
        }
        forceUpdate(n => n + 1);
    }, [gameState.currentPlayer]);

    // Physics update loop
    useFrame(() => {
        if (gameState.gamePhase !== 'shooting' && gameState.gamePhase !== 'waiting') return;

        const objs = objectsRef.current;
        let anyMoving = false;

        // Update positions and apply friction
        for (const obj of objs) {
            if (obj.pocketed) continue;

            obj.position.x += obj.velocity.x;
            obj.position.z += obj.velocity.z;

            obj.velocity.x *= FRICTION;
            obj.velocity.z *= FRICTION;

            if (Math.abs(obj.velocity.x) < 0.0005) obj.velocity.x = 0;
            if (Math.abs(obj.velocity.z) < 0.0005) obj.velocity.z = 0;

            if (Math.abs(obj.velocity.x) > 0.0005 || Math.abs(obj.velocity.z) > 0.0005) {
                anyMoving = true;
            }

            // Wall collisions
            const halfBoard = BOARD_SIZE / 2 - 0.25;
            if (obj.position.x - obj.radius < -halfBoard) {
                obj.position.x = -halfBoard + obj.radius;
                obj.velocity.x = -obj.velocity.x * 0.7;
            }
            if (obj.position.x + obj.radius > halfBoard) {
                obj.position.x = halfBoard - obj.radius;
                obj.velocity.x = -obj.velocity.x * 0.7;
            }
            if (obj.position.z - obj.radius < -halfBoard) {
                obj.position.z = -halfBoard + obj.radius;
                obj.velocity.z = -obj.velocity.z * 0.7;
            }
            if (obj.position.z + obj.radius > halfBoard) {
                obj.position.z = halfBoard - obj.radius;
                obj.velocity.z = -obj.velocity.z * 0.7;
            }

            // Check pockets
            const pockets = [
                [-BOARD_SIZE / 2 + 0.2, -BOARD_SIZE / 2 + 0.2],
                [BOARD_SIZE / 2 - 0.2, -BOARD_SIZE / 2 + 0.2],
                [-BOARD_SIZE / 2 + 0.2, BOARD_SIZE / 2 - 0.2],
                [BOARD_SIZE / 2 - 0.2, BOARD_SIZE / 2 - 0.2],
            ];

            for (const [px, pz] of pockets) {
                const dx = obj.position.x - px;
                const dz = obj.position.z - pz;
                const dist = Math.sqrt(dx * dx + dz * dz);

                if (dist < POCKET_RADIUS + 0.08 && !obj.pocketed) {
                    obj.pocketed = true;
                    obj.velocity.set(0, 0, 0);

                    // Play pocket sound
                    sounds.playPocketSound();

                    if (obj.type === 'coin') {
                        // Track pocketed coins this turn
                        setPocketedThisTurn(prev => [...prev, obj.id]);

                        // Track if queen was pocketed this turn
                        if (obj.coinType === 'queen') {
                            setQueenPocketedThisTurn(true);
                        }

                        setGameState(prev => {
                            const newCoins = prev.coins.map(c =>
                                c.id === obj.id ? { ...c, pocketed: true } : c
                            );

                            let player1Color = prev.player1Color;

                            // Assign colors based on first non-queen coin pocketed
                            if (!player1Color && obj.coinType !== 'queen') {
                                player1Color = prev.currentPlayer === 1 ? obj.coinType! : (obj.coinType === 'white' ? 'black' : 'white');
                            }

                            return { ...prev, coins: newCoins, player1Color };
                        });
                    }
                }
            }
        }

        // Collision detection between objects
        for (let i = 0; i < objs.length; i++) {
            for (let j = i + 1; j < objs.length; j++) {
                const a = objs[i];
                const b = objs[j];

                if (a.pocketed || b.pocketed) continue;

                const dx = b.position.x - a.position.x;
                const dz = b.position.z - a.position.z;
                const dist = Math.sqrt(dx * dx + dz * dz);
                const minDist = a.radius + b.radius;

                if (dist < minDist && dist > 0.001) {
                    // Collision response
                    const nx = dx / dist;
                    const nz = dz / dist;

                    // Relative velocity
                    const dvx = a.velocity.x - b.velocity.x;
                    const dvz = a.velocity.z - b.velocity.z;
                    const dvn = dvx * nx + dvz * nz;

                    // Only resolve if objects are approaching
                    if (dvn > 0) {
                        const restitution = 0.85;
                        const impulse = dvn * restitution;

                        // Play collision sound based on impact intensity
                        const impactIntensity = Math.min(dvn / 0.3, 1);
                        if (impactIntensity > 0.1) {
                            sounds.playCollisionSound(impactIntensity);
                        }

                        // Apply impulse (equal mass assumption)
                        a.velocity.x -= impulse * nx;
                        a.velocity.z -= impulse * nz;
                        b.velocity.x += impulse * nx;
                        b.velocity.z += impulse * nz;

                        // Separate objects to prevent overlap
                        const overlap = minDist - dist;
                        const separationX = (overlap / 2 + 0.01) * nx;
                        const separationZ = (overlap / 2 + 0.01) * nz;
                        a.position.x -= separationX;
                        a.position.z -= separationZ;
                        b.position.x += separationX;
                        b.position.z += separationZ;

                        anyMoving = true;
                    }
                }
            }
        }

        // Check if all stopped
        if (!anyMoving && gameState.gamePhase === 'waiting') {
            const striker = objectsRef.current.find(o => o.id === 'striker');
            const strikerPocketed = striker?.pocketed;

            // Get player's color
            const playerColor = gameState.currentPlayer === 1 ? gameState.player1Color :
                (gameState.player1Color === 'white' ? 'black' : 'white');

            // Analyze what was pocketed this turn
            const pocketedCoins = pocketedThisTurn.map(id => objectsRef.current.find(o => o.id === id)).filter(Boolean);
            const pocketedOwnColor = pocketedCoins.filter(coin => coin?.coinType === playerColor);


            let message: string | null = null;
            let nextPlayer = gameState.currentPlayer;
            let shouldChangeTurn = false;
            let player1Score = gameState.player1Score;
            let player2Score = gameState.player2Score;
            let queenCovered = gameState.queenCovered;
            let pendingQueenCover = gameState.pendingQueenCover;
            let queenPocketedBy = gameState.queenPocketedBy;

            // Handle striker foul
            if (strikerPocketed) {
                message = "Foul! Striker pocketed.";
                shouldChangeTurn = true;

                // Penalty: return one pocketed piece to center
                const currentPlayerColor = gameState.currentPlayer === 1 ? gameState.player1Color :
                    (gameState.player1Color === 'white' ? 'black' : 'white');

                // Find a pocketed coin of current player's color to return
                const coinToReturn = objectsRef.current.find(o =>
                    o.type === 'coin' && o.pocketed && o.coinType === currentPlayerColor
                );

                if (coinToReturn) {
                    coinToReturn.pocketed = false;
                    coinToReturn.position.set(0, 0.1, 0);
                    coinToReturn.velocity.set(0, 0, 0);
                    message += " One piece returned to board.";

                    // Update game state coins
                    setGameState(prev => ({
                        ...prev,
                        coins: prev.coins.map(c =>
                            c.id === coinToReturn.id ? { ...c, pocketed: false, position: [0, 0.1, 0] } : c
                        )
                    }));
                }

                // If queen was pending cover and striker fouled, return queen too
                if (pendingQueenCover) {
                    const queen = objectsRef.current.find(o => o.id === 'queen');
                    if (queen) {
                        queen.pocketed = false;
                        queen.position.set(0, 0.1, 0);
                        queen.velocity.set(0, 0, 0);
                        message += " Queen returned!";
                        pendingQueenCover = false;
                        queenPocketedBy = null;
                    }
                }
            } else {
                // Handle queen logic
                if (queenPocketedThisTurn) {
                    // Queen was pocketed this turn
                    if (pocketedOwnColor.length > 0) {
                        // Queen is covered! (pocketed own color in same shot)
                        queenCovered = true;
                        pendingQueenCover = false;
                        queenPocketedBy = null;
                        message = "Queen covered! +3 bonus points!";

                        // Award queen bonus points
                        if (gameState.currentPlayer === 1) {
                            player1Score += 3;
                        } else {
                            player2Score += 3;
                        }
                    } else {
                        // Queen needs covering next shot
                        pendingQueenCover = true;
                        queenPocketedBy = gameState.currentPlayer;
                        message = "Queen pocketed! Must cover with your piece next shot.";
                    }
                } else if (pendingQueenCover && queenPocketedBy === gameState.currentPlayer) {
                    // Player needs to cover queen this turn
                    if (pocketedOwnColor.length > 0) {
                        // Successfully covered!
                        queenCovered = true;
                        pendingQueenCover = false;
                        queenPocketedBy = null;
                        message = "Queen covered! +3 bonus points!";

                        if (gameState.currentPlayer === 1) {
                            player1Score += 3;
                        } else {
                            player2Score += 3;
                        }
                    } else {
                        // Failed to cover - return queen to center
                        const queen = objectsRef.current.find(o => o.id === 'queen');
                        if (queen) {
                            queen.pocketed = false;
                            queen.position.set(0, 0.1, 0);
                            queen.velocity.set(0, 0, 0);

                            setGameState(prev => ({
                                ...prev,
                                coins: prev.coins.map(c =>
                                    c.id === 'queen' ? { ...c, pocketed: false, position: [0, 0.1, 0] } : c
                                )
                            }));
                        }
                        pendingQueenCover = false;
                        queenPocketedBy = null;
                        message = "Failed to cover queen! Queen returned to center.";
                        shouldChangeTurn = true;
                    }
                }

                // Score points for own color coins
                if (pocketedOwnColor.length > 0) {
                    const points = pocketedOwnColor.length;
                    if (gameState.currentPlayer === 1) {
                        player1Score += points;
                    } else {
                        player2Score += points;
                    }

                    if (!message) {
                        message = `+${points} point${points > 1 ? 's' : ''}! Another turn!`;
                    }
                }

                // Determine turn change
                if (!shouldChangeTurn) {
                    // Keep turn if pocketed own color (and not just queen without cover)
                    const earnedAnotherTurn = pocketedOwnColor.length > 0 ||
                        (queenPocketedThisTurn && pendingQueenCover);
                    shouldChangeTurn = !earnedAnotherTurn;

                    if (shouldChangeTurn && !message) {
                        message = "No points. Turn passes.";
                    }
                }
            }

            nextPlayer = shouldChangeTurn ?
                (gameState.currentPlayer === 1 ? 2 : 1) :
                gameState.currentPlayer;

            // Check for winner (must have covered queen if they pocketed it)
            const whiteRemaining = objs.filter(o => o.coinType === 'white' && !o.pocketed).length;
            const blackRemaining = objs.filter(o => o.coinType === 'black' && !o.pocketed).length;

            let winner: 1 | 2 | null = null;
            if (gameState.player1Color) {
                const player1Remaining = gameState.player1Color === 'white' ? whiteRemaining : blackRemaining;
                const player2Remaining = gameState.player1Color === 'white' ? blackRemaining : whiteRemaining;

                // Can only win if queen is covered (or still on board for opponent to take)
                if (player1Remaining === 0 && (queenCovered || !objectsRef.current.find(o => o.id === 'queen')?.pocketed)) {
                    winner = 1;
                }
                if (player2Remaining === 0 && (queenCovered || !objectsRef.current.find(o => o.id === 'queen')?.pocketed)) {
                    winner = 2;
                }
            }

            setGameState(prev => ({
                ...prev,
                gamePhase: 'placement',
                currentPlayer: nextPlayer,
                player1Score,
                player2Score,
                queenCovered,
                pendingQueenCover,
                queenPocketedBy,
                lastMessage: message,
                winner
            }));

            // Reset for next turn
            setPocketedThisTurn([]);
            setQueenPocketedThisTurn(false);

            // Reset striker for next turn
            if (striker) {
                const baselineZ = nextPlayer === 1 ? 1.8 : -1.8;
                striker.position.set(0, 0.12, baselineZ);
                striker.velocity.set(0, 0, 0);
                striker.pocketed = false;
            }
        }
    });

    // Mouse handlers for positioning and shooting
    const handlePointerDown = useCallback((event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        const striker = objectsRef.current.find(o => o.id === 'striker');
        if (!striker || gameState.gamePhase !== 'placement') return;

        const point = event.point;
        const dx = point.x - striker.position.x;
        const dz = point.z - striker.position.z;
        const dist = Math.sqrt(dx * dx + dz * dz);

        // Check if clicking near striker
        if (dist < STRIKER_RADIUS * 3) {
            if (orbitControlsRef.current) {
                orbitControlsRef.current.enabled = false;
            }

            setDragMode('undecided');
            setDragStart({ x: point.x, z: point.z, strikerX: striker.position.x });
        }
    }, [gameState.gamePhase]);

    const handlePointerMove = useCallback((event: ThreeEvent<PointerEvent>) => {
        event.stopPropagation();
        const point = event.point;
        const striker = objectsRef.current.find(o => o.id === 'striker');
        if (!striker || !dragStart) return;

        if (dragMode === 'undecided') {
            const dx = point.x - dragStart.x;
            const dz = point.z - dragStart.z;
            if (Math.abs(dx) > 0.05 || Math.abs(dz) > 0.05) {
                if (Math.abs(dx) > Math.abs(dz) * 1.5) {
                    setDragMode('positioning');
                } else {
                    setDragMode('aiming');
                    setDragStart({ x: striker.position.x, z: striker.position.z, strikerX: striker.position.x });
                }
            }
        } else if (dragMode === 'positioning') {
            const dx = point.x - dragStart.x;
            const maxX = 1.2; 
            const newX = Math.max(-maxX, Math.min(maxX, dragStart.strikerX + dx));
            striker.position.x = newX;
            forceUpdate(n => n + 1);
        } else if (dragMode === 'aiming') {
            const dx = dragStart.x - point.x;
            const dz = dragStart.z - point.z;
            const MAX_DRAG_DISTANCE = 1.2; 
            const power = Math.min(Math.sqrt(dx * dx + dz * dz), MAX_DRAG_DISTANCE);
            const angle = Math.atan2(dz, dx);
            setAimDirection(new Vector3(Math.cos(angle) * power, 0, Math.sin(angle) * power));

            onPowerChange?.(power / MAX_DRAG_DISTANCE, true);
        }
    }, [dragMode, dragStart, onPowerChange]);

    const handlePointerUp = useCallback((event: ThreeEvent<PointerEvent>) => {
        if (orbitControlsRef.current) {
            orbitControlsRef.current.enabled = true;
        }

        // Only fire shot if we were actively dragging and have a valid aim direction
        if (dragMode === 'aiming' && dragStart && aimDirection) {
            event.stopPropagation();

            const POWER_MULTIPLIER = 0.25;
            const MAX_POWER = 0.8;
            const power = Math.min(aimDirection.length() * POWER_MULTIPLIER, MAX_POWER);

            // Only fire if there's meaningful power
            if (power > 0.05) {
                const striker = objectsRef.current.find(o => o.id === 'striker');
                if (striker) {
                    striker.velocity.x = aimDirection.x * POWER_MULTIPLIER;
                    striker.velocity.z = aimDirection.z * POWER_MULTIPLIER;

                    sounds.playStrikerSound(power / 0.4);

                    setGameState(prev => ({ ...prev, gamePhase: 'shooting' }));
                    setTimeout(() => {
                        setGameState(prev => ({ ...prev, gamePhase: 'waiting' }));
                    }, 50);
                }
            }
        }

        setDragMode('none');
        setDragStart(null);
        setAimDirection(null);
        onPowerChange?.(0, false);
    }, [dragMode, dragStart, aimDirection, setGameState, sounds, onPowerChange]);

    const handlePointerCancel = useCallback(() => {
        if (orbitControlsRef.current) {
            orbitControlsRef.current.enabled = true;
        }

        setDragMode('none');
        setDragStart(null);
        setAimDirection(null);
        onPowerChange?.(0, false);
    }, [onPowerChange]);

    const striker = objectsRef.current.find(o => o.id === 'striker');
    const coins = objectsRef.current.filter(o => o.type === 'coin');

    return (
        <>
            <PerspectiveCamera makeDefault position={[0, 4.4, 3.3]} fov={45} />
            <CameraController currentPlayer={gameState.currentPlayer} />
            <OrbitControls
                ref={orbitControlsRef}
                target={[0, -0.8, 0]}
                enablePan={false}
                minDistance={5}
                maxDistance={15}
                minPolarAngle={0.2}
                maxPolarAngle={Math.PI / 2.5}
                enableRotate={false}
            />

            <ambientLight intensity={0.5} />
            <directionalLight
                position={[5, 10, 5]}
                intensity={1}
                castShadow
                shadow-mapSize={[2048, 2048]}
            />
            <pointLight position={[-5, 8, -5]} intensity={0.5} />

            <CarromBoard themeName={boardTheme} />

            {/* Invisible interaction plane */}
            <mesh
                position={[0, 0.1, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
            >
                <planeGeometry args={[BOARD_SIZE * 2, BOARD_SIZE * 2]} />
                <meshBasicMaterial transparent opacity={0} />
            </mesh>

            {coins.map(obj => (
                <PhysicsCoin key={obj.id} obj={obj} theme={boardTheme} />
            ))}

            {striker && (
                <PhysicsStriker
                    obj={striker}
                    isDragging={dragMode === 'aiming'}
                    aimDirection={aimDirection}
                />
            )}
        </>
    );
};

export const GameScene = ({ gameState, setGameState, onPowerChange, boardTheme }: Omit<GameSceneProps, 'sounds'>) => {
    const sounds = useGameSounds();

    return (
        <div style={{ width: '100%', height: '100%', position: 'absolute', top: 0, left: 0 }}>
            <Canvas shadows>
                <GameContent gameState={gameState} setGameState={setGameState} onPowerChange={onPowerChange} sounds={sounds} boardTheme={boardTheme} />
            </Canvas>
        </div>
    );
};
