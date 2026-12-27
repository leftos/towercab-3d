import { useCallback, useEffect, useRef, useState } from 'react'
import { sceneryCard } from '@/services/SceneryService'

const ATTEMPTS = 3

type Pictures = Readonly<Record<string, string>>

function warnNoPicture(code: string, error: unknown): void {
  console.warn(`[useSceneryPictures] No picture for the scenery card of ${code}:`, error)
}

/**
 * Gets the pictures of the scenery cards, each once; one that fails is asked for twice more, then left out
 * @param onPicture - Called with each picture that arrives while its airport is still wanted
 * @param onGiveUp - Called with each airport that is left out while it is still wanted
 */
export function createPictureLoader(onPicture: (code: string, url: string) => void, onGiveUp: (code: string) => void) {
  const asked = new Set<string>()
  let wanted = new Set<string>()

  async function load(code: string): Promise<void> {
    let lastError: unknown
    for (let attempt = 0; attempt < ATTEMPTS && wanted.has(code); attempt++) {
      try {
        const url = await sceneryCard(code)
        if (wanted.has(code)) return onPicture(code, url)
      } catch (error) {
        lastError = error
      }
    }
    if (wanted.has(code)) {
      warnNoPicture(code, lastError)
      onGiveUp(code)
    } // Dropped, not failed: an airport that is listed again gets its picture then
    else asked.delete(code)
  }

  return {
    /** Sets the airports whose pictures are wanted */
    want: (codes: string[]) => {
      wanted = new Set(codes)
      for (const code of codes) {
        if (asked.has(code)) continue
        asked.add(code)
        void load(code)
      }
    },
    close: () => {
      wanted = new Set()
    },
  }
}

/**
 * The pictures of the scenery cards by airport code, while the calling component is mounted
 * @param codes - The airports that have a picture
 * @returns The pictures, and in `failed` the airports whose picture did not arrive or cannot be drawn
 */
export function useSceneryPictures(codes: string[]) {
  const [pictures, setPictures] = useState<Pictures>({})
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set<string>())
  const loaderRef = useRef<ReturnType<typeof createPictureLoader> | null>(null)
  const codeList = codes.join(' ')

  const markFailed = useCallback((code: string) => setFailed((before) => new Set([...before, code])), [])

  useEffect(() => {
    const loader = createPictureLoader((code, url) => setPictures((shown) => ({ ...shown, [code]: url })), markFailed)
    loaderRef.current = loader
    return loader.close
  }, [markFailed])

  useEffect(() => {
    loaderRef.current?.want(codeList.split(' ').filter(Boolean))
  }, [codeList])

  /** Goes back to the placeholder for a picture that arrived but cannot be drawn */
  const dropPicture = useCallback(
    (code: string) => {
      warnNoPicture(code, 'the file cannot be drawn')
      setPictures((shown) => Object.fromEntries(Object.entries(shown).filter(([other]) => other !== code)))
      markFailed(code)
    },
    [markFailed],
  )

  return { pictures, dropPicture, failed }
}
