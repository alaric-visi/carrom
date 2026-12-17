import { useRef, useEffect, useState, useCallback } from 'react';
import { Mesh, Vector3 } from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { STRIKER_RADIUS, BOARD_SIZE, FRICTION, POCKET_RADIUS } from './types';

interface StrikerProps {
    position: [number, number, number];
    velocity: React.MutableRefObject<{ [key: string]: Vector3 }>;
    onShoot: (power: number, angle: number) => void;
    onStrikerPocketed: () => void;
    onStrikerStop: () => void;
    canShoot: boolean;
    gamePhase: string;
    currentPlayer: 1 | 2;

}

export const Striker = ({
    position,
    velocity,
    onShoot,
    onStrikerPocketed,
    onStrikerStop,
    canShoot,
    gamePhase,
    currentPlayer,

}: StrikerProps) => {
    const meshRef = useRef<Mesh>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [dragStart, setDragStart] = useState<{ x: number; z: number } | null>(null);
    const [aimLine, setAimLine] = useState<{ x: number; z: number } | null>(null);
    const { camera, gl } = useThree();
    const strikerHeight = 0.1;

    useEffect(() => {
        if (!velocity.current['striker']) {
            velocity.current['striker'] = new Vector3(0, 0, 0);
        }
    }, [velocity]);

    useEffect(() => {
        if (meshRef.current && gamePhase === 'placement') {
            meshRef.current.position.set(position[0], position[1], position[2]);
            velocity.current['striker'] = new Vector3(0, 0, 0);
        }
    }, [position, gamePhase, velocity]);

    const getMousePosition = useCallback((event: MouseEvent) => {
        const rect = gl.domElement.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

        const vector = new Vector3(x, y, 0.5);
        vector.unproject(camera);
        const dir = vector.sub(camera.position).normalize();
        const distance = -camera.position.y / dir.y;
        const pos = camera.position.clone().add(dir.multiplyScalar(distance));

        return { x: pos.x, z: pos.z };
    }, [camera, gl.domElement]);

    useEffect(() => {
        if (!canShoot || gamePhase !== 'aiming') return;

        const handleMouseDown = (event: MouseEvent) => {
            if (!meshRef.current) return;
            const pos = getMousePosition(event);
            const dx = pos.x - meshRef.current.position.x;
            const dz = pos.z - meshRef.current.position.z;
            const dist = Math.sqrt(dx * dx + dz * dz);

            if (dist < STRIKER_RADIUS * 2) {
                setIsDragging(true);
                setDragStart({ x: meshRef.current.position.x, z: meshRef.current.position.z });
            }
        };

        const handleMouseMove = (event: MouseEvent) => {
            if (isDragging && dragStart && meshRef.current) {
                const pos = getMousePosition(event);
                setAimLine(pos);
            }
        };

        const handleMouseUp = (event: MouseEvent) => {
            if (isDragging && dragStart && meshRef.current) {
                const pos = getMousePosition(event);
                const dx = dragStart.x - pos.x;
                const dz = dragStart.z - pos.z;
                const power = Math.min(Math.sqrt(dx * dx + dz * dz) * 0.3, 0.5);
                const angle = Math.atan2(dz, dx);

                if (power > 0.02) {
                    onShoot(power, angle);
                    velocity.current['striker'] = new Vector3(
                        Math.cos(angle) * power,
                        0,
                        Math.sin(angle) * power
                    );
                }
            }
            setIsDragging(false);
            setDragStart(null);
            setAimLine(null);
        };

        gl.domElement.addEventListener('mousedown', handleMouseDown);
        gl.domElement.addEventListener('mousemove', handleMouseMove);
        gl.domElement.addEventListener('mouseup', handleMouseUp);

        return () => {
            gl.domElement.removeEventListener('mousedown', handleMouseDown);
            gl.domElement.removeEventListener('mousemove', handleMouseMove);
            gl.domElement.removeEventListener('mouseup', handleMouseUp);
        };
    }, [canShoot, gamePhase, isDragging, dragStart, getMousePosition, gl.domElement, onShoot, velocity]);

    useFrame(() => {
        if (!meshRef.current) return;

        const vel = velocity.current['striker'];
        if (!vel) return;

        if (gamePhase === 'shooting' || gamePhase === 'waiting') {
            // Apply velocity
            meshRef.current.position.x += vel.x;
            meshRef.current.position.z += vel.z;

            // Apply friction
            vel.x *= FRICTION;
            vel.z *= FRICTION;

            // Stop if very slow
            if (Math.abs(vel.x) < 0.001 && Math.abs(vel.z) < 0.001) {
                vel.x = 0;
                vel.z = 0;
                onStrikerStop();
            }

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
                    onStrikerPocketed();
                    return;
                }
            }
        }
    });

    const baselineZ = currentPlayer === 1 ? 1.8 : -1.8;

    return (
        <group>
            <mesh
                ref={meshRef}
                position={[position[0], position[1], baselineZ]}
                castShadow
            >
                <cylinderGeometry args={[STRIKER_RADIUS, STRIKER_RADIUS, strikerHeight, 32]} />
                <meshStandardMaterial
                    color="#d4af37"
                    roughness={0.1}
                    metalness={0.6}
                />
            </mesh>

            {/* Aim line */}
            {isDragging && dragStart && aimLine && meshRef.current && (
                <line>
                    <bufferGeometry>
                        <bufferAttribute
                            attach="attributes-position"
                            args={[
                                new Float32Array([
                                    meshRef.current.position.x, 0.2, meshRef.current.position.z,
                                    meshRef.current.position.x + (dragStart.x - aimLine.x) * 2,
                                    0.2,
                                    meshRef.current.position.z + (dragStart.z - aimLine.z) * 2
                                ]),
                                3
                            ]}
                        />
                    </bufferGeometry>
                    <lineBasicMaterial color="#ff6b35" linewidth={2} />
                </line>
            )}
        </group>
    );
};
