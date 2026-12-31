import { Agent as HttpAgent, request as httpRequest } from 'node:http'
import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http'
import { Agent as HttpsAgent, request as httpsRequest } from 'node:https'
import { Readable } from 'node:stream'

const httpAgent = new HttpAgent({ keepAlive: true })
const httpsAgent = new HttpsAgent({ keepAlive: true })
const BODILESS: ReadonlySet<number> = new Set([204, 205, 304])

function start(url: URL, options: RequestOptions): ClientRequest {
  if (url.protocol === 'http:') return httpRequest(url, { ...options, agent: httpAgent })
  return httpsRequest(url, { ...options, agent: httpsAgent })
}

function responseOf(message: IncomingMessage): Response {
  const headers = new Headers()
  for (let at = 0; at < message.rawHeaders.length; at += 2) headers.append(message.rawHeaders[at], message.rawHeaders[at + 1])
  const status = message.statusCode ?? 0
  if (!BODILESS.has(status)) return new Response(Readable.toWeb(message) as ReadableStream, { status, headers })
  message.resume()
  return new Response(null, { status, headers })
}

function ask(url: URL, options: RequestOptions): Promise<Response> {
  return new Promise((done, fail) => {
    const request = start(url, options)
    let hasReply = false
    request.on('response', (message) => {
      hasReply = true
      try {
        done(responseOf(message))
      } catch (error) {
        message.destroy()
        fail(error)
      }
    })
    request.on('error', (error: NodeJS.ErrnoException) => {
      // A kept connection the host closed just as it was used again: the request never got there.
      // Once a reply has begun it did get there, and the reset is the body's error.
      if (!hasReply && request.reusedSocket && error.code === 'ECONNRESET') ask(url, options).then(done, fail)
      else fail(error)
    })
    request.end()
  })
}

/**
 * GETs an address as `fetch` does, but leaves the body as it arrived, still in its Content-Encoding: Node's own `fetch`
 * decodes it and takes a compressed body that ends halfway for a whole one. Never follows a redirect.
 */
export const rawFetch: typeof fetch = (input, init) => {
  const headers = { 'user-agent': 'node', ...Object.fromEntries(new Headers(init?.headers)) }
  return ask(new URL(String(input)), { headers, signal: init?.signal ?? undefined })
}
