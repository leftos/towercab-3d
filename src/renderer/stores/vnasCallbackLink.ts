/** What every sign-in link starts with: the address the browser sign-in returns to */
const SIGN_IN_LINK_PREFIX = 'tc3d://oauth/callback'

/** The error for a callback link the host refused, since it is not of the sign-in in progress */
export const FOREIGN_SIGN_IN_LINK =
  'That link is not from the sign-in in progress. Finish in the newest browser tab, or connect again.'

/** The error for pasted text that is no sign-in link at all */
export const NOT_A_SIGN_IN_LINK = `That is not a sign-in link. Paste the whole link, which starts with ${SIGN_IN_LINK_PREFIX}.`

/**
 * Whether `text` can be a sign-in link at all. Whose sign-in a link belongs to, the host alone decides.
 *
 * @param text - The pasted text or the deep link the app received
 */
export function isSignInLink(text: string): boolean {
  return text.startsWith(SIGN_IN_LINK_PREFIX)
}

/**
 * Refuse a callback: show `reason` as the error, leaving the connection state as it is, and throw it.
 *
 * @param reason - Why the callback is refused
 * @param setError - Writes the error the user sees
 * @throws Always, with `reason` as the message
 */
export function refuseCallback(reason: string, setError: (error: string) => void): never {
  setError(reason)
  throw new Error(reason)
}
