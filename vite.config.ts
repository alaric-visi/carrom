/// <reference types="vitest/config" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { onlineOrigin, securityPolicy } from './config/securityHeaders.ts';
import { securityHeaders } from './config/securityHeadersPlugin.ts';

export default defineConfig(({ mode }) => {
  // Online play's server, if this build has one (docs/online.md). The page's
  // security policy allows a connection to it and to nothing else.
  // loadEnv reads the .env files, and the process's own environment over them.
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const policy = securityPolicy(onlineOrigin(env.VITE_ONLINE_URL));
  // Which build this is, for error reports: set VITE_RELEASE, or the host's
  // commit (Netlify's COMMIT_REF, GitHub's GITHUB_SHA), or the version and date.
  const release =
    env.VITE_RELEASE ||
    (process.env.COMMIT_REF ?? process.env.GITHUB_SHA ?? '').slice(0, 12) ||
    `${process.env.npm_package_version ?? 'dev'}+${new Date().toISOString().slice(0, 10)}`;
  return {
    define: { 'import.meta.env.VITE_RELEASE': JSON.stringify(release) },
    // Relative URLs, so the build works from any folder on any host.
    base: './',
    plugins: [react(), tailwindcss(), securityHeaders(policy)],
    build: {
      // Serve fonts as files, never inlined as data: URLs, so the Content
      // Security Policy can allow fonts from this site only.
      assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined),
      // The 3D scene is one large lazy chunk by design; scripts/check-bundle-size.mjs
      // holds each chunk to its own budget instead.
      chunkSizeWarningLimit: 1000,
    },
    // The computer opponent's Web Worker is bundled as an ES module, from this site.
    worker: { format: 'es' },
    // Serve the production build with the same headers as the live site.
    preview: { headers: { ...policy.headers } },
    test: {
      include: ['src/**/*.test.{ts,tsx}', 'config/**/*.test.ts', 'server/**/*.test.ts'],
      environment: 'node',
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}', 'server/**/*.ts'],
        exclude: [
          'src/**/*.test.{ts,tsx}',
          'src/**/*.benchmark.ts',
          'src/main.tsx',
          'src/ai/ai.worker.ts',
          'server/**/*.test.ts',
          // Starts the server from the environment: run by hand and in the end-to-end tests.
          'server/main.ts',
        ],
        reporter: ['text', 'html'],
        // The game logic must stay well tested. Components and rendering are
        // covered by the Playwright tests and the board's pixel comparison.
        thresholds: Object.fromEntries(
          [
            'src/game/**',
            'src/state/**',
            'src/audio/**',
            'src/input/gesture.ts',
            'src/input/haptics.ts',
            'src/render/cameraFit.ts',
            'src/render/merge.ts',
            'src/render/quality.ts',
            'src/render/themes.ts',
            'src/render/pieceGeometry.ts',
            'src/render/board/shapes.ts',
            'src/render/effects/drops.ts',
            'src/render/effects/sparks.ts',
            'src/render/effects/shake.ts',
            'src/render/effects/index.ts',
            'src/render/look/noise.ts',
            'src/render/look/woodGrain.ts',
            'src/render/look/textures.ts',
            'src/ai/**',
            'src/ui/noticeMessage.ts',
            'src/ui/statusText.ts',
            'src/ui/lesson.ts',
            'src/i18n/**',
            'src/input/keyboard.ts',
            'src/render/powerFill.ts',
            'src/app/storage.ts',
            'src/app/stats.ts',
            'src/online/**',
            'server/**',
          ].map((glob) => [glob, { lines: 90, statements: 90, functions: 90, branches: 70 }]),
        ),
      },
    },
  };
});
