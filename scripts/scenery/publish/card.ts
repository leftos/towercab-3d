export const CARD = 'card.webp'

const CARD_WIDTH = 640
const CARD_HEIGHT = 360
const MAX_CARD_BYTES = 150 * 1024
const RIFF_HEADER_BYTES = 12
/** Where the data of the first chunk starts, after the RIFF header, the chunk's name and its length. */
const CHUNK_DATA = 20
const LOSSY_START_CODE = 0x9d012a
const LOSSLESS_SIGNATURE = 0x2f
const FOURTEEN_BITS = 0x3fff

interface PictureSize {
  width: number
  height: number
}

function lossySize(bytes: Buffer): PictureSize | null {
  if (bytes.length < CHUNK_DATA + 10 || bytes.readUIntBE(CHUNK_DATA + 3, 3) !== LOSSY_START_CODE) return null
  return {
    width: bytes.readUInt16LE(CHUNK_DATA + 6) & FOURTEEN_BITS,
    height: bytes.readUInt16LE(CHUNK_DATA + 8) & FOURTEEN_BITS,
  }
}

function losslessSize(bytes: Buffer): PictureSize | null {
  if (bytes.length < CHUNK_DATA + 5 || bytes[CHUNK_DATA] !== LOSSLESS_SIGNATURE) return null
  const packed = bytes.readUInt32LE(CHUNK_DATA + 1)
  return { width: (packed & FOURTEEN_BITS) + 1, height: ((packed >>> 14) & FOURTEEN_BITS) + 1 }
}

function extendedSize(bytes: Buffer): PictureSize | null {
  if (bytes.length < CHUNK_DATA + 10) return null
  return { width: bytes.readUIntLE(CHUNK_DATA + 4, 3) + 1, height: bytes.readUIntLE(CHUNK_DATA + 7, 3) + 1 }
}

/** How each kind of WebP file, by the name of its first chunk, gives the size of its picture. */
const SIZE_READERS = new Map([
  ['VP8 ', lossySize],
  ['VP8L', losslessSize],
  ['VP8X', extendedSize],
])

function isWebp(bytes: Buffer): boolean {
  return (
    bytes.length >= RIFF_HEADER_BYTES &&
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  )
}

function pictureSize(bytes: Buffer): PictureSize | null {
  return SIZE_READERS.get(bytes.toString('latin1', 12, 16))?.(bytes) ?? null
}

/** What is wrong with the bytes of a card picture; none when it can be published. */
export function checkCard(bytes: Buffer): string[] {
  if (!isWebp(bytes)) return [`${CARD}: is not a WebP file`]
  const errors: string[] = []
  if (bytes.length > MAX_CARD_BYTES) {
    errors.push(`${CARD}: is ${bytes.length} bytes, over the limit of ${MAX_CARD_BYTES} (150 KB)`)
  }
  const length = bytes.readUInt32LE(4) + 8
  if (length !== bytes.length) errors.push(`${CARD}: has ${bytes.length} bytes, but its header says ${length}`)
  const size = pictureSize(bytes)
  if (!size) {
    errors.push(`${CARD}: has no WebP header that gives its size`)
  } else if (size.width !== CARD_WIDTH || size.height !== CARD_HEIGHT) {
    errors.push(`${CARD}: is ${size.width} by ${size.height}, expected ${CARD_WIDTH} by ${CARD_HEIGHT}`)
  }
  return errors
}

export const NO_CARD = `no ${CARD}, the WebP picture of ${CARD_WIDTH} by ${CARD_HEIGHT} for the scenery screen`
