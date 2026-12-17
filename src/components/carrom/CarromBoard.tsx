import { useRef, useMemo } from 'react';
import { Mesh } from 'three';
import * as THREE from 'three';
import { BOARD_SIZE, POCKET_RADIUS } from './types';
import { BoardTheme, boardThemes, BoardThemeName } from './boardThemes';

interface CarromBoardProps {
    themeName?: BoardThemeName;
}
const PocketNet = ({ position, theme }: { position: [number, number, number]; theme: BoardTheme }) => {
    return (
        <group position={position}>
            {/* Pocket hole - visible on the board surface */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.06, 0]}>
                <circleGeometry args={[POCKET_RADIUS + 0.05, 32]} />
                <meshStandardMaterial color="#0a0a0a" />
            </mesh>

            {/* Pocket rim - brass colored */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.065, 0]}>
                <ringGeometry args={[POCKET_RADIUS + 0.03, POCKET_RADIUS + 0.12, 32]} />
                <meshStandardMaterial color={theme.pocketRim} metalness={0.7} roughness={0.25} />
            </mesh>

            {/* Pocket rim inner edge */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.064, 0]}>
                <ringGeometry args={[POCKET_RADIUS, POCKET_RADIUS + 0.03, 32]} />
                <meshStandardMaterial color="#1a1a1a" />
            </mesh>

            {/* Net mesh - visible pouch */}
            <mesh position={[0, -0.1, 0]} rotation={[Math.PI, 0, 0]}>
                <coneGeometry args={[POCKET_RADIUS + 0.02, 0.22, 16, 1, true]} />
                <meshStandardMaterial
                    color={theme.pocketNet}
                    roughness={0.85}
                    side={THREE.DoubleSide}
                />
            </mesh>

            {/* Net gathering ring at bottom */}
            <mesh position={[0, -0.2, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.05, 0.018, 8, 16]} />
                <meshStandardMaterial color={theme.pocketNet} roughness={0.7} />
            </mesh>
        </group>
    );
};

// Decorative petal/leaf shape for center and corners
const PetalShape = ({ position, rotation, scale = 1, color = "#1a0f0a" }: {
    position: [number, number, number];
    rotation: number;
    scale?: number;
    color?: string;
}) => {
    const petalShape = useMemo(() => {
        const shape = new THREE.Shape();
        shape.moveTo(0, 0);
        shape.bezierCurveTo(0.03 * scale, 0.08 * scale, 0.05 * scale, 0.12 * scale, 0, 0.18 * scale);
        shape.bezierCurveTo(-0.05 * scale, 0.12 * scale, -0.03 * scale, 0.08 * scale, 0, 0);
        return shape;
    }, [scale]);

    return (
        <mesh position={position} rotation={[-Math.PI / 2, 0, rotation]}>
            <shapeGeometry args={[petalShape]} />
            <meshStandardMaterial color={color} side={THREE.DoubleSide} />
        </mesh>
    );
};

// Small decorative dot
const DecorativeDot = ({ position, radius = 0.02, color = "#1a0f0a" }: {
    position: [number, number, number];
    radius?: number;
    color?: string;
}) => (
    <mesh position={position} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[radius, 16]} />
        <meshStandardMaterial color={color} />
    </mesh>
);

export const CarromBoard = ({ themeName = 'classic' }: CarromBoardProps) => {
    const boardRef = useRef<Mesh>(null);
    const theme = boardThemes[themeName];
    const frameThickness = 0.45;
    const frameHeight = 0.18;
    const surfaceHeight = 0.05;
    const y = surfaceHeight + 0.002;

    // Corner pocket positions
    const pocketPositions: [number, number, number][] = [
        [-BOARD_SIZE / 2 + 0.2, 0, -BOARD_SIZE / 2 + 0.2],
        [BOARD_SIZE / 2 - 0.2, 0, -BOARD_SIZE / 2 + 0.2],
        [-BOARD_SIZE / 2 + 0.2, 0, BOARD_SIZE / 2 - 0.2],
        [BOARD_SIZE / 2 - 0.2, 0, BOARD_SIZE / 2 - 0.2],
    ];

    // Corner arrow positions and rotations
    const cornerArrows = [
        { pos: [-1.55, -1.55], rot: Math.PI / 4 },
        { pos: [1.55, -1.55], rot: -Math.PI / 4 },
        { pos: [-1.55, 1.55], rot: (3 * Math.PI) / 4 },
        { pos: [1.55, 1.55], rot: (-3 * Math.PI) / 4 },
    ];

    return (
        <group>
            {/* Board Surface */}
            <mesh position={[0, surfaceHeight / 2, 0]} ref={boardRef} receiveShadow>
                <boxGeometry args={[BOARD_SIZE, surfaceHeight, BOARD_SIZE]} />
                <meshStandardMaterial color={theme.surface} roughness={0.2} />
            </mesh>

            {/* Corner Pockets with Nets */}
            {pocketPositions.map((pos, i) => (
                <PocketNet key={i} position={pos} theme={theme} />
            ))}

            {/* ===== OUTER DECORATIVE BORDERS ===== */}

            {/* Outermost border - thick */}
            <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
                <ringGeometry args={[2.02, 2.08, 4]} />
                <meshStandardMaterial color={theme.linesSecondary} />
            </mesh>

            {/* Second border line */}
            <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
                <ringGeometry args={[1.92, 1.95, 4]} />
                <meshStandardMaterial color={theme.lines} />
            </mesh>

            {/* Inner playing area border - double line */}
            <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
                <ringGeometry args={[1.78, 1.82, 4]} />
                <meshStandardMaterial color={theme.lines} />
            </mesh>
            <mesh position={[0, y, 0]} rotation={[-Math.PI / 2, 0, Math.PI / 4]}>
                <ringGeometry args={[1.72, 1.74, 4]} />
                <meshStandardMaterial color={theme.linesSecondary} />
            </mesh>

            {/* ===== CENTER DESIGN - Multiple concentric circles ===== */}

            {/* Outermost center circle */}
            <mesh position={[0, y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[1.05, 1.1, 64]} />
                <meshStandardMaterial color={theme.lines} />
            </mesh>

            {/* Second outer circle */}
            <mesh position={[0, y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.92, 0.95, 64]} />
                <meshStandardMaterial color={theme.linesSecondary} />
            </mesh>

            {/* Third circle with accent tint */}
            <mesh position={[0, y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.78, 0.82, 64]} />
                <meshStandardMaterial color={theme.centerRing} />
            </mesh>

            {/* Fourth circle */}
            <mesh position={[0, y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.65, 0.68, 64]} />
                <meshStandardMaterial color={theme.lines} />
            </mesh>

            {/* Fifth circle - decorative */}
            <mesh position={[0, y + 0.001, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.52, 0.55, 64]} />
                <meshStandardMaterial color={theme.linesSecondary} />
            </mesh>

            {/* Inner circles for queen placement */}
            <mesh position={[0, y + 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.28, 0.32, 64]} />
                <meshStandardMaterial color={theme.lines} />
            </mesh>

            {/* Queen circle - outer */}
            <mesh position={[0, y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.15, 0.2, 64]} />
                <meshStandardMaterial color={theme.queenOuter} />
            </mesh>

            {/* Queen circle - inner filled */}
            <mesh position={[0, y + 0.003, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.12, 64]} />
                <meshStandardMaterial color={theme.queenInner} />
            </mesh>

            {/* Center dot */}
            <mesh position={[0, y + 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <circleGeometry args={[0.03, 32]} />
                <meshStandardMaterial color={theme.lines} />
            </mesh>

            {/* ===== CENTER DECORATIVE PETALS ===== */}
            {[...Array(8)].map((_, i) => (
                <PetalShape
                    key={`center-petal-${i}`}
                    position={[0, y + 0.002, 0]}
                    rotation={(i * Math.PI) / 4}
                    scale={2.8}
                    color={theme.linesSecondary}
                />
            ))}

            {/* Small decorative dots around center */}
            {[...Array(8)].map((_, i) => {
                const angle = (i * Math.PI) / 4 + Math.PI / 8;
                const radius = 0.42;
                return (
                    <DecorativeDot
                        key={`center-dot-${i}`}
                        position={[Math.cos(angle) * radius, y + 0.002, Math.sin(angle) * radius]}
                        radius={0.025}
                        color={theme.accentPrimary}
                    />
                );
            })}

            {/* ===== DIAGONAL LINES FROM CENTER TO CORNERS ===== */}
            {[Math.PI / 4, (3 * Math.PI) / 4, (-Math.PI) / 4, (-3 * Math.PI) / 4].map((angle, i) => (
                <group key={`diag-${i}`} rotation={[0, angle, 0]}>
                    {/* Main diagonal line */}
                    <mesh position={[0, y + 0.001, -1.4]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[0.03, 0.65]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    {/* Parallel decorative lines */}
                    <mesh position={[0.06, y + 0.001, -1.35]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[0.015, 0.5]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>
                    <mesh position={[-0.06, y + 0.001, -1.35]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[0.015, 0.5]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>
                </group>
            ))}

            {/* ===== CORNER ARROW MARKINGS ===== */}
            {cornerArrows.map((arrow, i) => (
                <group key={`arrow-${i}`} position={[arrow.pos[0], y + 0.001, arrow.pos[1]]} rotation={[-Math.PI / 2, 0, arrow.rot]}>
                    {/* Arrow body - thicker */}
                    <mesh position={[0, 0.18, 0]}>
                        <planeGeometry args={[0.05, 0.4]} />
                        <meshStandardMaterial color={theme.accentPrimary} />
                    </mesh>
                    {/* Arrow body outline */}
                    <mesh position={[0.035, 0.18, 0]}>
                        <planeGeometry args={[0.015, 0.4]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>
                    <mesh position={[-0.035, 0.18, 0]}>
                        <planeGeometry args={[0.015, 0.4]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>
                    {/* Arrow head - larger */}
                    <mesh position={[0, 0, 0]} rotation={[0, 0, 0]}>
                        <bufferGeometry>
                            <bufferAttribute
                                attach="attributes-position"
                                args={[new Float32Array([-0.1, 0.08, 0, 0.1, 0.08, 0, 0, -0.12, 0]), 3]}
                            />
                        </bufferGeometry>
                        <meshStandardMaterial color={theme.accentPrimary} side={THREE.DoubleSide} />
                    </mesh>
                    {/* Decorative circles at arrow base */}
                    <mesh position={[0, 0.4, 0]}>
                        <ringGeometry args={[0.03, 0.05, 16]} />
                        <meshStandardMaterial color={theme.accentSecondary} />
                    </mesh>
                </group>
            ))}

            {/* ===== CARDINAL DIRECTION ARROWS ===== */}
            {[0, Math.PI / 2, Math.PI, -Math.PI / 2].map((rotation, i) => (
                <group key={`card-${i}`} rotation={[0, rotation, 0]}>
                    {/* Main arrow line */}
                    <mesh position={[0, y + 0.001, -1.55]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[0.035, 0.55]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    {/* Decorative side lines */}
                    <mesh position={[0.05, y + 0.001, -1.45]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[0.012, 0.35]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>
                    <mesh position={[-0.05, y + 0.001, -1.45]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[0.012, 0.35]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>
                    {/* Circle at arrow base */}
                    <mesh position={[0, y + 0.001, -1.22]} rotation={[-Math.PI / 2, 0, 0]}>
                        <ringGeometry args={[0.05, 0.08, 24]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    <mesh position={[0, y + 0.001, -1.22]} rotation={[-Math.PI / 2, 0, 0]}>
                        <circleGeometry args={[0.03, 16]} />
                        <meshStandardMaterial color={theme.accentPrimary} />
                    </mesh>
                    {/* Arrow tip circles */}
                    <mesh position={[0, y + 0.001, -1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                        <circleGeometry args={[0.025, 16]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                </group>
            ))}

            {/* ===== STRIKER BASELINES WITH FULL DECORATIONS ===== */}
            {[-1, 1].map((side) => (
                <group key={side}>
                    {/* Main baseline - thicker */}
                    <mesh position={[0, y + 0.001, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[2.9, 0.035]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>

                    {/* Parallel inner lines */}
                    <mesh position={[0, y + 0.001, side * 1.68]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[2.5, 0.02]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    <mesh position={[0, y + 0.001, side * 1.58]} rotation={[-Math.PI / 2, 0, 0]}>
                        <planeGeometry args={[2.2, 0.012]} />
                        <meshStandardMaterial color={theme.linesSecondary} />
                    </mesh>

                    {/* Center striker circle - outer ring */}
                    <mesh position={[0, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                        <ringGeometry args={[0.14, 0.18, 32]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    {/* Center striker circle - inner */}
                    <mesh position={[0, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                        <circleGeometry args={[0.12, 32]} />
                        <meshStandardMaterial color={theme.accentSecondary} transparent opacity={0.4} />
                    </mesh>
                    <mesh position={[0, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                        <ringGeometry args={[0.08, 0.1, 32]} />
                        <meshStandardMaterial color={theme.accentPrimary} />
                    </mesh>

                    {/* Moon/crescent shapes at baseline ends - enhanced */}
                    {[-1.35, 1.35].map((x, i) => (
                        <group key={`moon-${side}-${i}`}>
                            {/* Outer arc */}
                            <mesh position={[x, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                                <ringGeometry args={[0.14, 0.18, 32, 1, x > 0 ? Math.PI : 0, Math.PI]} />
                                <meshStandardMaterial color={theme.lines} />
                            </mesh>
                            {/* Inner arc */}
                            <mesh position={[x, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                                <ringGeometry args={[0.08, 0.1, 32, 1, x > 0 ? Math.PI : 0, Math.PI]} />
                                <meshStandardMaterial color={theme.linesSecondary} />
                            </mesh>
                            {/* End dots */}
                            <mesh position={[x * 0.85, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                                <circleGeometry args={[0.04, 16]} />
                                <meshStandardMaterial color={theme.lines} />
                            </mesh>
                            <mesh position={[x * 0.85, y + 0.002, side * 1.82]} rotation={[-Math.PI / 2, 0, 0]}>
                                <circleGeometry args={[0.02, 16]} />
                                <meshStandardMaterial color={theme.accentPrimary} />
                            </mesh>
                        </group>
                    ))}

                    {/* Additional decorative dots along baseline */}
                    {[-0.6, -0.3, 0.3, 0.6].map((x, i) => (
                        <DecorativeDot
                            key={`baseline-dot-${side}-${i}`}
                            position={[x, y + 0.002, side * 1.68]}
                            radius={0.018}
                            color={theme.linesSecondary}
                        />
                    ))}
                </group>
            ))}

            {/* ===== CORNER DECORATIVE AREAS ===== */}
            {pocketPositions.map((pos, i) => {
                const xSign = pos[0] > 0 ? 1 : -1;
                const zSign = pos[2] > 0 ? 1 : -1;
                return (
                    <group key={`corner-dec-${i}`}>
                        {/* Corner bracket lines - enhanced */}
                        <mesh
                            position={[pos[0] - xSign * 0.45, y + 0.001, pos[2]]}
                            rotation={[-Math.PI / 2, 0, 0]}
                        >
                            <planeGeometry args={[0.35, 0.03]} />
                            <meshStandardMaterial color={theme.lines} />
                        </mesh>
                        <mesh
                            position={[pos[0], y + 0.001, pos[2] - zSign * 0.45]}
                            rotation={[-Math.PI / 2, 0, 0]}
                        >
                            <planeGeometry args={[0.03, 0.35]} />
                            <meshStandardMaterial color={theme.lines} />
                        </mesh>

                        {/* Corner decorative arcs */}
                        <mesh
                            position={[pos[0] - xSign * 0.35, y + 0.001, pos[2] - zSign * 0.35]}
                            rotation={[-Math.PI / 2, 0, 0]}
                        >
                            <ringGeometry args={[0.15, 0.18, 32, 1,
                                i === 0 ? Math.PI : i === 1 ? Math.PI / 2 : i === 2 ? -Math.PI / 2 : 0,
                                Math.PI / 2]} />
                            <meshStandardMaterial color={theme.accentPrimary} />
                        </mesh>

                        {/* Small corner dots */}
                        <DecorativeDot
                            position={[pos[0] - xSign * 0.5, y + 0.001, pos[2] - zSign * 0.5]}
                            radius={0.025}
                            color={theme.lines}
                        />
                    </group>
                );
            })}

            {/* ===== MID-SIDE DECORATIVE ELEMENTS ===== */}
            {[
                { pos: [0, -1.95], rot: 0 },
                { pos: [0, 1.95], rot: Math.PI },
                { pos: [-1.95, 0], rot: -Math.PI / 2 },
                { pos: [1.95, 0], rot: Math.PI / 2 },
            ].map((side, i) => (
                <group key={`mid-dec-${i}`} position={[side.pos[0], y + 0.001, side.pos[1]]} rotation={[-Math.PI / 2, 0, side.rot]}>
                    {/* Central ornament */}
                    <mesh>
                        <circleGeometry args={[0.06, 6]} />
                        <meshStandardMaterial color={theme.accentSecondary} />
                    </mesh>
                    <mesh>
                        <ringGeometry args={[0.06, 0.08, 6]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    {/* Side dots */}
                    <mesh position={[-0.15, 0, 0]}>
                        <circleGeometry args={[0.025, 16]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                    <mesh position={[0.15, 0, 0]}>
                        <circleGeometry args={[0.025, 16]} />
                        <meshStandardMaterial color={theme.lines} />
                    </mesh>
                </group>
            ))}

            {/* ===== WOODEN FRAME ===== */}
            {/* Top Frame */}
            <mesh position={[0, frameHeight / 2 + surfaceHeight, -BOARD_SIZE / 2 - frameThickness / 2]} castShadow receiveShadow>
                <boxGeometry args={[BOARD_SIZE + frameThickness * 2, frameHeight, frameThickness]} />
                <meshStandardMaterial color={theme.frame} roughness={0.3} metalness={0.05} />
            </mesh>
            {/* Bottom Frame */}
            <mesh position={[0, frameHeight / 2 + surfaceHeight, BOARD_SIZE / 2 + frameThickness / 2]} castShadow receiveShadow>
                <boxGeometry args={[BOARD_SIZE + frameThickness * 2, frameHeight, frameThickness]} />
                <meshStandardMaterial color={theme.frame} roughness={0.3} metalness={0.05} />
            </mesh>
            {/* Left Frame */}
            <mesh position={[-BOARD_SIZE / 2 - frameThickness / 2, frameHeight / 2 + surfaceHeight, 0]} castShadow receiveShadow>
                <boxGeometry args={[frameThickness, frameHeight, BOARD_SIZE]} />
                <meshStandardMaterial color={theme.frame} roughness={0.3} metalness={0.05} />
            </mesh>
            {/* Right Frame */}
            <mesh position={[BOARD_SIZE / 2 + frameThickness / 2, frameHeight / 2 + surfaceHeight, 0]} castShadow receiveShadow>
                <boxGeometry args={[frameThickness, frameHeight, BOARD_SIZE]} />
                <meshStandardMaterial color={theme.frame} roughness={0.3} metalness={0.05} />
            </mesh>

            {/* Frame inner beveled edge */}
            {[-1, 1].map((side) => (
                <group key={`bevel-${side}`}>
                    <mesh position={[0, surfaceHeight + 0.04, side * (BOARD_SIZE / 2 - 0.06)]}>
                        <boxGeometry args={[BOARD_SIZE - 0.4, 0.08, 0.12]} />
                        <meshStandardMaterial color={theme.frameInner} roughness={0.35} />
                    </mesh>
                    <mesh position={[side * (BOARD_SIZE / 2 - 0.06), surfaceHeight + 0.04, 0]}>
                        <boxGeometry args={[0.12, 0.08, BOARD_SIZE - 0.4]} />
                        <meshStandardMaterial color={theme.frameInner} roughness={0.35} />
                    </mesh>
                </group>
            ))}

            {/* Frame corner decorative caps - brass */}
            {pocketPositions.map((pos, i) => (
                <group key={`cap-${i}`}>
                    <mesh
                        position={[pos[0] * 1.2, frameHeight + surfaceHeight, pos[2] * 1.2]}
                        castShadow
                    >
                        <cylinderGeometry args={[0.18, 0.22, 0.06, 24]} />
                        <meshStandardMaterial color={theme.frameCaps} metalness={0.7} roughness={0.2} />
                    </mesh>
                    {/* Inner cap detail */}
                    <mesh
                        position={[pos[0] * 1.2, frameHeight + surfaceHeight + 0.03, pos[2] * 1.2]}
                    >
                        <cylinderGeometry args={[0.1, 0.12, 0.02, 24]} />
                        <meshStandardMaterial color={theme.frameCapsInner} metalness={0.75} roughness={0.15} />
                    </mesh>
                </group>
            ))}

            {/* Frame edge brass trim */}
            {[
                { pos: [0, BOARD_SIZE / 2 + frameThickness / 2 + 0.01], rot: 0 },
                { pos: [0, -BOARD_SIZE / 2 - frameThickness / 2 - 0.01], rot: 0 },
            ].map((edge, i) => (
                <mesh key={`trim-${i}`} position={[edge.pos[0], frameHeight + surfaceHeight + 0.01, edge.pos[1]]}>
                    <boxGeometry args={[BOARD_SIZE * 0.6, 0.02, 0.04]} />
                    <meshStandardMaterial color={theme.frameCaps} metalness={0.6} roughness={0.25} />
                </mesh>
            ))}
        </group>
    );
};
