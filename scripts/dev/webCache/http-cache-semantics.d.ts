/** The part of http-cache-semantics the web cache uses; the package describes itself in JSDoc, which TypeScript does not read. */
declare module 'http-cache-semantics' {
  interface PolicyRequest {
    method?: string
    url?: string
    headers: Record<string, string>
  }

  interface PolicyResponse {
    status?: number
    headers: Record<string, string>
  }

  /** What a policy is kept as; `resh` are the reply's headers. */
  interface PolicyObject {
    v: number
    resh: Record<string, string>
  }

  export default class CachePolicy {
    constructor(request: PolicyRequest, response: PolicyResponse, options?: { shared?: boolean })
    static fromObject(kept: PolicyObject): CachePolicy
    now(): number
    storable(): boolean
    /** `revalidation` is set when upstream has to be asked */
    evaluateRequest(request: PolicyRequest): { revalidation?: { headers: Record<string, string> } }
    revalidationHeaders(request: PolicyRequest): Record<string, string>
    revalidatedPolicy(
      request: PolicyRequest,
      response: PolicyResponse,
    ): { policy: CachePolicy; modified: boolean; matches: boolean }
    toObject(): PolicyObject
  }
}
