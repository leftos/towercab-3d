/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly DEV: boolean
  readonly PROD: boolean
  readonly SSR: boolean
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

// App version from package.json (injected at build time)
declare const APP_VERSION: string

// Whether TC3D_DEV_TOOLS=1 was set for the build; read it through HAS_DEV_TOOLS
declare const __DEV_TOOLS__: boolean

// What a page of a development server sends through its web cache (scripts/dev/webCache/plugin.ts); null in a release
declare const __WEB_CACHE__: import('@/utils/webCacheShim').WebCachePageConfig | null
