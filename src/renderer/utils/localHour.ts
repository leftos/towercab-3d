/**
 * The local hour at a place, for the building lights.
 *
 * With a time zone the hour is the civil hour there, so daylight saving is followed. An empty time
 * zone, or one the browser refuses, falls back to the longitude's hour (UTC + lon / 15).
 */

/** A place to read the local hour at. */
export interface LocalPlace {
  /** IANA time zone name, e.g. "America/Los_Angeles"; empty falls back to the longitude */
  tz: string
  /** Longitude in degrees, east positive */
  lon: number
}

/** Time zones the browser already refused and warned about, so each warns once. */
const warnedTimeZones = new Set<string>()

function longitudeHour(date: Date, lon: number): number {
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  return (((utcHours + lon / 15) % 24) + 24) % 24
}

function hourFromParts(parts: Intl.DateTimeFormatPart[]): number {
  let hour = 0
  let minute = 0
  let second = 0
  for (const part of parts) {
    if (part.type === 'hour') hour = Number(part.value) % 24
    else if (part.type === 'minute') minute = Number(part.value)
    else if (part.type === 'second') second = Number(part.value)
  }
  return hour + minute / 60 + second / 3600
}

/**
 * Reads the local hour at a place, 0 <= hour < 24, with minutes as a fraction.
 *
 * @param date - Instant to read the hour at
 * @param place - Time zone and longitude of the place
 * @returns The place's civil hour, or the longitude hour when the time zone is empty or refused
 */
export function localHour(date: Date, place: LocalPlace): number {
  if (!place.tz) return longitudeHour(date, place.lon)
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone: place.tz,
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
      hourCycle: 'h23',
    }).formatToParts(date)
  } catch (error) {
    if (!warnedTimeZones.has(place.tz)) {
      warnedTimeZones.add(place.tz)
      console.warn(`[localHour] Unknown time zone "${place.tz}"; using the longitude hour instead.`, error)
    }
    return longitudeHour(date, place.lon)
  }
  return hourFromParts(parts)
}
