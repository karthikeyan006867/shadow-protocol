/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

declare const __CLERK_PUBLISHABLE_KEY__: string;

interface ImportMetaEnv {
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
  readonly NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
