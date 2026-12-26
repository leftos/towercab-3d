import { beforeEach, expect, it, vi } from 'vitest'
import { createPictureLoader } from '@/hooks/useSceneryPictures'

const sceneryCard = vi.hoisted(() => vi.fn<(code: string) => Promise<string>>())
vi.mock('@/services/SceneryService', () => ({ sceneryCard }))

interface Call {
  code: string
  resolve: (url: string) => void
  reject: (error: Error) => void
}

let calls: Call[]
let shown: [string, string][]
let gaveUp: string[]
let loader: ReturnType<typeof createPictureLoader>

beforeEach(() => {
  vi.restoreAllMocks()
  calls = []
  shown = []
  gaveUp = []
  sceneryCard.mockReset()
  sceneryCard.mockImplementation(
    (code) =>
      new Promise((resolve, reject) => {
        calls.push({ code, resolve, reject })
      }),
  )
  loader = createPictureLoader(
    (code, url) => shown.push([code, url]),
    (code) => gaveUp.push(code),
  )
})

/** Settles the oldest call and lets everything that follows from it run */
async function settle(end: (call: Call) => void): Promise<void> {
  const call = calls.shift()
  if (!call) throw new Error('No picture was asked for')
  end(call)
  for (let turn = 0; turn < 10; turn++) await Promise.resolve()
}

const arrives = () => settle(({ code, resolve }) => resolve(`url of ${code}`))
const fails = () => settle(({ reject }) => reject(new Error('unavailable')))

it('asks once for each airport, however often the list comes', async () => {
  loader.want(['KLAX', 'KSFO'])
  loader.want(['KLAX', 'KSFO'])
  expect(calls.map(({ code }) => code)).toEqual(['KLAX', 'KSFO'])
  await arrives()
  await arrives()
  loader.want(['KLAX', 'KSFO'])
  expect(calls).toEqual([])
  expect(shown).toEqual([
    ['KLAX', 'url of KLAX'],
    ['KSFO', 'url of KSFO'],
  ])
})

it('tries again twice without a word', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  loader.want(['KSFO'])
  await fails()
  await fails()
  await arrives()
  expect(shown).toEqual([['KSFO', 'url of KSFO']])
  expect(warned).not.toHaveBeenCalled()
})

it('gives up after three failures, with one warning', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  loader.want(['KSFO'])
  for (let attempt = 0; attempt < 3; attempt++) await fails()
  loader.want(['KSFO'])
  expect(calls).toEqual([])
  expect(shown).toEqual([])
  expect(gaveUp).toEqual(['KSFO'])
  expect(warned).toHaveBeenCalledOnce()
})

it('drops what comes after closing, and asks no more', async () => {
  const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
  loader.want(['KLAX', 'KSFO'])
  loader.close()
  await arrives()
  await fails()
  expect(calls).toEqual([])
  expect(shown).toEqual([])
  expect(gaveUp).toEqual([])
  expect(warned).not.toHaveBeenCalled()
})

it('drops a picture of an airport that is no longer listed, and asks again when it is back', async () => {
  loader.want(['KLAX', 'KSFO'])
  loader.want(['KLAX'])
  await arrives()
  await arrives()
  expect(shown).toEqual([['KLAX', 'url of KLAX']])
  loader.want(['KLAX', 'KSFO'])
  await arrives()
  expect(shown).toHaveLength(2)
})
