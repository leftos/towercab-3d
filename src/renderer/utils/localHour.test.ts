import { describe, expect, it, vi } from 'vitest'
import { localHour } from '@/utils/localHour'

const KSFO = { tz: 'America/Los_Angeles', lon: -122.375 }

describe('localHour', () => {
  it("reads the airport's civil hour across a DST change", () => {
    // 2026-03-08: 02:00 PST becomes 03:00 PDT at 10:00 UTC.
    expect(localHour(new Date('2026-03-08T09:30:00Z'), KSFO)).toBe(1.5)
    expect(localHour(new Date('2026-03-08T10:30:00Z'), KSFO)).toBe(3.5)
    // 2026-11-01: 02:00 PDT becomes 01:00 PST at 09:00 UTC.
    expect(localHour(new Date('2026-11-01T08:30:00Z'), KSFO)).toBe(1.5)
    expect(localHour(new Date('2026-11-01T10:30:00Z'), KSFO)).toBe(2.5)
  })

  it('falls back to the longitude when tz is empty', () => {
    expect(localHour(new Date('2026-06-15T12:00:00Z'), { tz: '', lon: 90 })).toBe(18)
    expect(localHour(new Date('2026-06-15T12:00:00Z'), { tz: '', lon: -120 })).toBe(4)
    expect(localHour(new Date('2026-06-15T23:00:00Z'), { tz: '', lon: 120 })).toBe(7)
    expect(localHour(new Date('2026-06-15T03:00:00Z'), { tz: '', lon: -120 })).toBe(19)
  })

  it('falls back and warns once for a time zone the browser refuses', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const place = { tz: 'Not/AZone', lon: 90 }
    expect(localHour(new Date('2026-06-15T12:00:00Z'), place)).toBe(18)
    expect(localHour(new Date('2026-06-15T12:00:00Z'), place)).toBe(18)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('Not/AZone')
    warn.mockRestore()
  })

  it('gives midnight as 0, never 24', () => {
    expect(localHour(new Date('2026-06-15T00:00:00Z'), { tz: 'UTC', lon: 0 })).toBe(0)
    expect(localHour(new Date('2026-06-15T00:00:00Z'), { tz: '', lon: 0 })).toBe(0)
  })
})
