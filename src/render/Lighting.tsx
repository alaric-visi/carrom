/** How far the key light's shadows reach from the middle of the board. */
const SHADOW_REACH = 3.6;

/**
 * One warm key light from above, like a lamp over the table, with a cooler
 * fill from the other side. Daylight is brighter and less orange.
 */
export const Lighting = ({ shadowMap, daylight }: { shadowMap: number; daylight: boolean }) => (
  <>
    <hemisphereLight
      args={[
        daylight ? '#fff3e2' : '#ffdcb4',
        daylight ? '#6f5d4a' : '#2a1c12',
        daylight ? 0.9 : 0.5,
      ]}
    />
    <directionalLight
      // A new light when the shadow map size changes, so its old map is freed.
      key={shadowMap}
      position={[-3, 10, 4]}
      color={daylight ? '#fff3e3' : '#ffd8a8'}
      intensity={daylight ? 2.3 : 2.9}
      castShadow={shadowMap > 0}
      shadow-mapSize={[shadowMap || 512, shadowMap || 512]}
      shadow-camera-left={-SHADOW_REACH}
      shadow-camera-right={SHADOW_REACH}
      shadow-camera-top={SHADOW_REACH}
      shadow-camera-bottom={-SHADOW_REACH}
      shadow-camera-near={4}
      shadow-camera-far={16}
      shadow-bias={-0.0004}
      shadow-normalBias={0.015}
      shadow-radius={4}
    />
    <directionalLight
      position={[5, 6, -4]}
      color={daylight ? '#dce7ff' : '#8ea3cc'}
      intensity={daylight ? 0.6 : 0.4}
    />
  </>
);
