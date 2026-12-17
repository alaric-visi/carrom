import { defineConfig } from 'vite';

/**
 * Builds the online game server (server/main.ts) into one file,
 * dist-server/server.js, with its dependencies inside: it runs with plain
 * `node`, no node_modules needed. See docs/online.md.
 */
export default defineConfig({
  // No public/ copying or HTML: this is a Node program.
  publicDir: false,
  build: {
    ssr: 'server/main.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node22',
    sourcemap: true,
    minify: false,
    rolldownOptions: {
      output: { entryFileNames: 'server.js' },
      external: [
        // ws and pg use these native add-ons if they're installed, and work without them.
        'bufferutil',
        'utf-8-validate',
        'pg-native',
        // PGlite (DATABASE_URL=memory:) is for development and tests, never production.
        '@electric-sql/pglite',
      ],
    },
  },
  ssr: { noExternal: true, target: 'node' },
});
