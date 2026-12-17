/**
 * Whether the browser can draw the board. three.js needs WebGL 2; this asks
 * for a context once and gives it straight back, so it doesn't count against
 * the browser's limit on live contexts.
 */
export function webglAvailable(): boolean {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return false;
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
