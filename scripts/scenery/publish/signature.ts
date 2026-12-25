import { spawnSync } from 'node:child_process'
import { createHash, createPublicKey, verify as verifyEd25519 } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { removeTempFolder } from './tempFolder.ts'
import { messageOf } from './types.ts'

const TRUSTED_COMMENT_PREFIX = 'trusted comment: '
const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex')

export interface PublicKeyInfo {
  keyLine: string
  keyId: Buffer
  rawKey: Buffer
}

export interface SignatureParts {
  untrustedComment: string
  algorithm: string
  keyId: Buffer
  signature: Buffer
  trustedComment: string
  globalSignature: Buffer
}

export interface SignInput {
  keyPath: string
  password: string
  repoRoot: string
  warn(line: string): void
}

export function sceneryKeyPath(env: Record<string, string | undefined>, home = homedir()): string {
  const configured = env.TC3D_SCENERY_KEY?.trim()
  if (configured) return resolve(configured)
  return join(home, '.tauri', 'towercab-3d-scenery.key')
}

function decodeBase64(text: string, what: string): Buffer {
  const compact = text.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(compact)) throw new Error(`${what} is not valid base64`)
  return Buffer.from(compact, 'base64')
}

export function parsePublicKeyLine(keyLine: string): PublicKeyInfo {
  const line = keyLine.trim()
  const raw = decodeBase64(line, 'the public key')
  if (raw.length !== 42) throw new Error(`the public key is ${raw.length} bytes, expected 42`)
  const algorithm = raw.toString('latin1', 0, 2)
  if (algorithm !== 'Ed') throw new Error(`public key algorithm is ${JSON.stringify(algorithm)}, expected "Ed"`)
  return { keyLine: line, keyId: raw.subarray(2, 10), rawKey: raw.subarray(10, 42) }
}

export function readPublicKey(keyPath: string): PublicKeyInfo {
  const path = `${keyPath}.pub`
  if (!existsSync(path)) throw new Error(`no public key at ${path}; it sits beside the private key`)
  const encoded = readFileSync(path, 'utf8').trim()
  const text = decodeBase64(encoded, path).toString('utf8')
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  if (lines.length < 2) throw new Error(`${path} is not a base64 minisign public key`)
  return parsePublicKeyLine(lines[1])
}

function exactLines(text: string, what: string): string[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  if (lines.length !== 4) throw new Error(`${what} has ${lines.length} lines, expected 4`)
  return lines
}

export function parseSignature(text: string): SignatureParts {
  const lines = exactLines(text, 'the signature')
  const raw = decodeBase64(lines[1], 'the signature line')
  if (raw.length !== 74) throw new Error(`the signature line is ${raw.length} bytes, expected 74`)
  const global = decodeBase64(lines[3], 'the global signature')
  if (global.length !== 64) throw new Error(`the global signature is ${global.length} bytes, expected 64`)
  if (!lines[2].startsWith(TRUSTED_COMMENT_PREFIX)) throw new Error('the signature has no trusted comment line')
  return {
    untrustedComment: lines[0],
    algorithm: raw.toString('latin1', 0, 2),
    keyId: raw.subarray(2, 10),
    signature: raw.subarray(10, 74),
    trustedComment: lines[2].slice(TRUSTED_COMMENT_PREFIX.length),
    globalSignature: global,
  }
}

function ed25519Key(rawKey: Buffer) {
  return createPublicKey({
    key: Buffer.concat([ED25519_SPKI_PREFIX, rawKey]),
    format: 'der',
    type: 'spki',
  })
}

export function verifySignature(data: Buffer, parts: SignatureParts, publicKey: PublicKeyInfo): void {
  if (parts.algorithm === 'Ed') {
    throw new Error('signature uses the legacy Ed algorithm; a prehashed ED signature is required')
  }
  if (parts.algorithm !== 'ED') {
    throw new Error(`signature algorithm ${JSON.stringify(parts.algorithm)} is not supported`)
  }
  if (!parts.keyId.equals(publicKey.keyId)) throw new Error('signature was made with a different key id')
  const key = ed25519Key(publicKey.rawKey)
  const digest = createHash('blake2b512').update(data).digest()
  if (!verifyEd25519(null, digest, key, parts.signature)) {
    throw new Error('signature does not match the signed bytes')
  }
  const comment = Buffer.from(parts.trustedComment, 'utf8')
  const global = Buffer.concat([parts.signature, comment])
  if (!verifyEd25519(null, global, key, parts.globalSignature)) {
    throw new Error('trusted comment signature does not match')
  }
}

function splitSignedList(bytes: Buffer): { signatureText: string; json: Buffer } {
  let newlines = 0
  for (let at = 0; at < bytes.length; at++) {
    if (bytes[at] !== 0x0a) continue
    newlines += 1
    if (newlines === 4) {
      return {
        signatureText: bytes.subarray(0, at + 1).toString('utf8'),
        json: bytes.subarray(at + 1),
      }
    }
  }
  throw new Error('the list has no four-line signature')
}

export function verifySignedList(bytes: Buffer, publicKeyLine: string): Buffer {
  const { signatureText, json } = splitSignedList(bytes)
  const key = parsePublicKeyLine(publicKeyLine)
  const parts = parseSignature(signatureText)
  verifySignature(json, parts, key)
  return json
}

function redact(text: string, password: string): string {
  return password ? text.split(password).join('***') : text
}

function normalizeSignature(decoded: string): string {
  return `${exactLines(decoded, 'the signing tool output').join('\n')}\n`
}

export function signListJson(json: Buffer, input: SignInput): string {
  const dir = mkdtempSync(join(tmpdir(), 'tc3d-scenery-sign-'))
  try {
    const file = join(dir, 'scenery-1.json')
    writeFileSync(file, json)
    const signer = join(input.repoRoot, 'node_modules', '@tauri-apps', 'cli', 'tauri.js')
    const env: NodeJS.ProcessEnv = { ...process.env, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: input.password }
    delete env.TAURI_SIGNING_PRIVATE_KEY
    delete env.TAURI_SIGNING_PRIVATE_KEY_PATH
    const result = spawnSync(process.execPath, [signer, 'signer', 'sign', '-f', input.keyPath, file], {
      encoding: 'utf8',
      env,
      windowsHide: true,
    })
    if (result.error) throw new Error(`could not run the signing tool: ${redact(result.error.message, input.password)}`)
    if (result.status !== 0) {
      const output = redact(`${result.stderr ?? ''} ${result.stdout ?? ''}`.trim(), input.password)
      const detail = output || `exit code ${result.status}`
      throw new Error(`signing failed: ${detail}`)
    }
    const sigPath = `${file}.sig`
    if (!existsSync(sigPath)) throw new Error('signing failed: the signing tool wrote no .sig file')
    let decoded: string
    try {
      decoded = decodeBase64(readFileSync(sigPath, 'utf8').trim(), 'the signature file').toString('utf8')
    } catch (error) {
      throw new Error(`signing failed: ${messageOf(error)}`)
    }
    return normalizeSignature(decoded)
  } finally {
    removeTempFolder(dir, input.warn)
  }
}
