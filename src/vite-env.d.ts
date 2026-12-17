/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The online game server's WebSocket address (wss://...). Online play is hidden without it. */
  readonly VITE_ONLINE_URL?: string;
  /** Which build this is, for error reports. Set by vite.config.ts. */
  readonly VITE_RELEASE: string;
}
