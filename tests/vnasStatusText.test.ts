import { describe, expect, it } from 'vitest'
import type { VnasEnvironment, VnasStatus } from '../src/renderer/types/vnas'
import {
  getRoomAirportNotice,
  getVnasErrorLine,
  getVnasFacilityChip,
  getVnasSessionEndNote,
  getVnasStateLabel,
} from '../src/renderer/utils/vnasStatusText'

function status(overrides: Partial<VnasStatus>): VnasStatus {
  return {
    state: 'waitingForSession',
    environment: 'yaat1',
    subscribedFacilities: [],
    error: null,
    available: true,
    lastSessionEnd: null,
    sessionKind: null,
    sessionSerial: null,
    ...overrides,
  }
}

const YAAT: VnasEnvironment[] = ['yaat1', 'yaatlocal']
const VNAS: VnasEnvironment[] = ['live', 'sweatbox1', 'sweatbox2', 'test']

describe('vNAS status text', () => {
  it('row 1: waits for a YAAT room or CRC on YAAT servers', () => {
    for (const environment of YAAT) {
      expect(getVnasStateLabel(status({ environment })), environment).toBe('Waiting for a YAAT room or CRC...')
    }
  })

  it('keeps "Waiting for CRC..." on Live, Sweatbox and Test', () => {
    for (const environment of VNAS) {
      expect(getVnasStateLabel(status({ environment })), environment).toBe('Waiting for CRC...')
    }
  })

  it('row 2: between rooms, the same label with the last reason as the note', () => {
    const between = status({ lastSessionEnd: { reason: 'Room closed', forcible: false } })
    expect(getVnasStateLabel(between)).toBe('Waiting for a YAAT room or CRC...')
    expect(getVnasSessionEndNote(between)).toBe('Room closed')
    expect(getVnasSessionEndNote(status({}))).toBeNull()
  })

  it('row 3: joining a room while subscribing; a CRC session keeps its label', () => {
    const label = (sessionKind: VnasStatus['sessionKind']) => getVnasStateLabel(status({ state: 'subscribing', sessionKind }))
    expect(label('room')).toBe('Joining room...')
    expect(label('crc')).toMatch(/\S/)
    expect(label('crc')).not.toBe(label('room'))
    expect(label(null)).toBe(label('crc'))
  })

  it('row 4: connected in a room marks the facility chip; a CRC session keeps the plain chip', () => {
    const room = status({ state: 'connected', sessionKind: 'room', subscribedFacilities: ['OAK'] })
    expect(getVnasStateLabel(room)).toBe('Connected')
    expect(getVnasFacilityChip(room)).toBe('OAK · room')

    const crc = status({ state: 'connected', sessionKind: 'crc', subscribedFacilities: ['OAK', 'SFO'] })
    expect(getVnasStateLabel(crc)).toBe('Connected')
    expect(getVnasFacilityChip(crc)).toBe('OAK, SFO')
  })

  it('shows no chip before connected or with no facility', () => {
    expect(getVnasFacilityChip(status({ state: 'subscribing', subscribedFacilities: ['OAK'] }))).toBeNull()
    expect(getVnasFacilityChip(status({ state: 'connected', sessionKind: 'room' }))).toBeNull()
  })

  it('row 5: a kick reads as removed by the instructor', () => {
    const kicked = status({
      state: 'disconnected',
      error: 'Removed from the room',
      lastSessionEnd: { reason: 'Removed from the room', forcible: true },
    })
    expect(getVnasStateLabel(kicked)).toBe('Disconnected')
    expect(getVnasErrorLine(kicked)).toBe('Removed from the room by the instructor')
    expect(getVnasSessionEndNote(kicked)).toBeNull()
  })

  it('shows any other error as given', () => {
    expect(getVnasErrorLine(status({ state: 'disconnected', error: 'boom' }))).toBe('boom')
    expect(getVnasErrorLine(status({ state: 'disconnected' }))).toBeNull()
  })

  it('row 6: names the room airport that has no tower view', () => {
    const [before, after, ...more] = getRoomAirportNotice('XYZ').split('XYZ')
    const unnamed = getRoomAirportNotice('')

    expect(more).toEqual([])
    expect(unnamed.startsWith(before) && unnamed.endsWith(after), unnamed).toBe(true)
    expect(unnamed.slice(before.length, -after.length)).toMatch(/\w/)
  })

  it('has a label of its own for each other state', () => {
    const states = ['disconnected', 'authenticating', 'connecting', 'joiningSession', 'unavailable', 'connected'] as const
    const labels = states.map((state) => getVnasStateLabel(status({ state })))

    expect(new Set(labels).size).toBe(states.length)
    for (const [i, state] of states.entries()) expect(labels[i], state).toMatch(/\S/)
    for (const [i, state] of states.entries()) expect(labels[i], 'the raw state').not.toBe(state)
  })
})
