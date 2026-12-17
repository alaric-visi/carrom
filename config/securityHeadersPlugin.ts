import type { Plugin } from 'vite';
import { headersFile, securityPolicy, type SecurityPolicy } from './securityHeaders.ts';

/**
 * Adds the Content Security Policy to the built index.html and writes
 * dist/_headers. Build only: the dev server relies on inline scripts for hot
 * reloading, which the policy forbids.
 */
export function securityHeaders(policy: SecurityPolicy = securityPolicy()): Plugin {
  return {
    name: 'carrom:security-headers',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: policy.meta },
        // Before every script and stylesheet, so the policy covers them all.
        injectTo: 'head-prepend',
      },
    ],
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(policy.headers) });
    },
  };
}
