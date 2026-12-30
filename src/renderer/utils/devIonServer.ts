import { Ion } from 'cesium'
import { HAS_DEV_TOOLS } from '@/constants/devTools'
import { isRemoteMode } from '@/utils/remoteMode'

/**
 * Sets Cesium's default ion access token. With the dev tools in a page the headless dev server
 * (`pnpm run vite:headless`, scripts/dev/devApi.ts) or the film script serves, the token is that server's placeholder
 * (`ION_PLACEHOLDER` in scripts/dev/settingsView.ts): Cesium's ion server is then pointed at the dev
 * server's `/api/ion/` route, which forwards asset-endpoint calls to ion with the real token, so the
 * browser only ever holds the per-asset tokens ion returns. The placeholder is written inline so a
 * release drops it with the branch.
 */
export function setIonAccessToken(token: string): void {
  Ion.defaultAccessToken = token
  if (HAS_DEV_TOOLS && isRemoteMode() && token === 'tc3d-dev-api-ion-placeholder') {
    Ion.defaultServer = `${window.location.origin}/api/ion/`
  }
}
