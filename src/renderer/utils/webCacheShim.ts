/** The addresses a development server's web cache takes, and where it answers for them (scripts/dev/webCache/config.ts). */
export interface WebCachePageConfig {
  prefix: string
  routes: readonly { host: string; path: string }[]
}

/** The parts of a page the shim reads and replaces. */
type ShimScope = Pick<Window & typeof globalThis, 'XMLHttpRequest' | 'fetch' | 'location' | 'Request'>

/**
 * The address on this page's own server that answers for a GET of a listed address, or null for every other request,
 * which goes out as it is.
 */
export function webCacheAddress(
  address: string,
  method: string,
  page: string,
  { prefix, routes }: WebCachePageConfig,
): string | null {
  if (method.toUpperCase() !== 'GET' || !URL.canParse(address, page)) return null
  const url = new URL(address, page)
  // Bing gives a page on http its tiles on http too; the server asks for every listed address over https.
  if (!['http:', 'https:'].includes(url.protocol) || url.username !== '' || url.password !== '') return null
  const isListed = routes.some(({ host, path }) => url.host === host && url.pathname.startsWith(path))
  return isListed ? `${new URL(page).origin}${prefix}${url.host}${url.pathname}${url.search}` : null
}

function patchXhr(scope: ShimScope, config: WebCachePageConfig): void {
  const { prototype } = scope.XMLHttpRequest
  const open = prototype.open as (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) => void
  prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    open.call(this, method, webCacheAddress(String(url), method, scope.location.href, config) ?? url, ...rest)
  }
}

function patchFetch(scope: ShimScope, config: WebCachePageConfig): void {
  const send = scope.fetch
  scope.fetch = (input, init) => {
    const request = input instanceof scope.Request ? input : null
    const method = init?.method ?? request?.method ?? 'GET'
    const routed = webCacheAddress(request?.url ?? String(input), method, scope.location.href, config)
    if (routed === null) return send.call(scope, input, init)
    return send.call(scope, request ? new scope.Request(routed, request) : routed, init)
  }
}

/** Whether a page is on this machine's own dev server, the only place the web cache's route answers. */
export function isLoopbackPage(address: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(address).hostname)
}

/**
 * Sends the page's downloads of listed addresses through its development server's web cache. Only the address of a request
 * changes: its headers and its answer are those of the listed host. An image element's own download is not seen.
 * A page under any other host name than this machine's own is left as it is.
 */
export function installWebCacheShim(scope: ShimScope, config: WebCachePageConfig): void {
  if (!isLoopbackPage(scope.location.href)) return
  patchXhr(scope, config)
  patchFetch(scope, config)
}
