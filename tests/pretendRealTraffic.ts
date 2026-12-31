/**
 * A pretend RealTraffic server for the tests, standing behind the desktop host's commands. It keeps the rules of the
 * real one: a request before its wait is over is refused (406), a session ends after 120 s without use, one licence
 * has one session, and an answer holds the aircraft of the asked box only. A sign-in starts the wait as well. Its time
 * runs with `performance.now()`, so with fake timers it moves only as the test moves it, and setting the computer's
 * clock leaves it alone.
 */

const SESSION_IDLE_MS = 120_000
/** After how long the desktop host itself ends a request without an answer */
export const HOST_TIME_LIMIT_MS = 10_000

export interface PretendAircraft {
  callsign: string
  lat: number
  lon: number
  /** When it was last seen, or last moved when it is parked; the time of the answer when left out */
  seenAt?: number
  /** Its ground speed in knots; 200 when left out */
  speed?: number
  /** Its hex id; one made from the callsign when left out */
  hex?: string
}

/**
 * What becomes of one request: answered, refused with a status, cut off before the server has it, carried out with its
 * answer lost, or never answered
 */
export type Fate = 'answered' | number | 'lost' | 'answerLost' | 'never'

export interface PretendRequest {
  command: string
  at: number
  /** The middle of the asked box, for a request for aircraft */
  lat?: number
  lon?: number
}

interface BoxParams {
  guid: string
  latMin: number
  latMax: number
  lonMin: number
  lonMax: number
}

interface HeldRequest {
  command: string
  end: (fate: Fate) => void
}

type Command = 'auth' | 'deauth' | 'traffic' | 'parked_traffic'

const isForAircraft = (command: string) => command === 'realtraffic_traffic' || command === 'realtraffic_parked_traffic'

export class PretendRealTraffic {
  /** The wait it asks for after each answer */
  rrl = 3000
  moving: PretendAircraft[] = []
  parked: PretendAircraft[] = []
  /** Every request since the start, in order */
  requests: PretendRequest[] = []
  /** The requests for aircraft that came before the wait was over */
  early: PretendRequest[] = []
  /** Whether requests wait until the test ends them with `endHeld` */
  holding: (command: string) => boolean = () => false
  held: HeldRequest[] = []
  mostAtOnce = 0
  released: string[] = []

  private fates = new Map<string, Fate[]>()
  private session: { guid: string; usedAt: number } | null = null
  private sessions = 0
  private notBefore = 0
  private asking = 0
  /** What the server's own clock is ahead of `performance.now()` */
  private readonly epoch = Date.now() - performance.now()

  /** The server's own time, in epoch milliseconds */
  now(): number {
    return this.epoch + performance.now()
  }

  /** The command's next requests meet these fates, in order; after them, requests are answered again */
  next(command: Command, ...fates: Fate[]): void {
    const key = `realtraffic_${command}`
    this.fates.set(key, [...(this.fates.get(key) ?? []), ...fates])
  }

  /** The requests of one command */
  of(command: Command): PretendRequest[] {
    return this.requests.filter((request) => request.command === `realtraffic_${command}`)
  }

  /** The requests for aircraft that have no answer yet */
  get inFlight(): number {
    return this.asking
  }

  hasSession(): boolean {
    return this.session !== null && this.now() - this.session.usedAt < SESSION_IDLE_MS
  }

  /** Ends the session, as the server does for reasons of its own */
  dropSession(): void {
    this.session = null
  }

  /** Lets another program hold the licence's only session, until it leaves it alone for 120 s */
  takeSessionElsewhere(): void {
    this.session = { guid: 'ELSEWHERE', usedAt: this.now() }
  }

  /** Ends a held request, the oldest unless `index` names another */
  endHeld(fate: Fate = 'answered', index = 0): void {
    const [held] = this.held.splice(index, 1)
    if (!held) throw new Error('No request is held')
    held.end(fate)
  }

  /** Answers the held requests and all that follow, whatever was planned for them */
  answerAll(): void {
    this.fates.clear()
    this.holding = () => false
    while (this.held.length > 0) this.endHeld()
  }

  /** Stands in for the host's `invoke`; commands of other parts of the app do nothing */
  invoke = async (command: string, args?: Record<string, unknown>): Promise<unknown> => {
    if (command === 'realtraffic_deauth') return this.signOut(String(args?.guid))
    if (command !== 'realtraffic_auth' && !isForAircraft(command)) return null
    const params = args?.params as BoxParams | undefined
    this.note(command, params)
    if (isForAircraft(command)) this.asking += 1
    this.mostAtOnce = Math.max(this.mostAtOnce, this.asking)
    try {
      const fate = await this.fateOf(command)
      return await (command === 'realtraffic_auth' ? this.signIn(fate) : this.answer(command, params as BoxParams, fate))
    } finally {
      if (isForAircraft(command)) {
        this.asking -= 1
        this.startWait()
      }
    }
  }

  private startWait(): void {
    this.notBefore = this.now() + this.rrl
  }

  private note(command: string, params: BoxParams | undefined): void {
    const middle = params && { lat: (params.latMin + params.latMax) / 2, lon: (params.lonMin + params.lonMax) / 2 }
    const request = { command, at: this.now(), ...middle }
    this.requests.push(request)
    if (isForAircraft(command) && this.now() < this.notBefore) this.early.push(request)
  }

  private fateOf(command: string): Promise<Fate> {
    const planned = this.fates.get(command)?.shift()
    if (planned !== undefined) return Promise.resolve(planned)
    if (!this.holding(command)) return Promise.resolve('answered')
    return new Promise((resolve) => {
      this.held.push({ command, end: resolve })
    })
  }

  private async meet(fate: Fate): Promise<void> {
    if (fate === 'never') {
      await new Promise((resolve) => setTimeout(resolve, HOST_TIME_LIMIT_MS))
      throw 'RealTraffic request failed: operation timed out'
    }
    if (fate === 'lost') throw 'RealTraffic request failed: connection closed'
  }

  /** Throws when the answer to a request the server has carried out is lost */
  private sendAnswer<T>(fate: Fate, answer: T): T {
    if (fate === 'answerLost') throw 'RealTraffic request failed: connection closed'
    return answer
  }

  private async signIn(fate: Fate): Promise<unknown> {
    await this.meet(fate)
    if (typeof fate === 'number') return { success: false, status: fate, error: 'Refused by the server' }
    if (this.hasSession()) return this.sendAnswer(fate, { success: false, status: 405, error: 'License in use' })
    this.sessions += 1
    this.session = { guid: `GUID-${this.sessions}`, usedAt: this.now() }
    this.startWait()
    const { guid } = this.session
    return this.sendAnswer(fate, { success: true, guid, isPro: false, trafficRateLimit: this.rrl, weatherRateLimit: 60_000 })
  }

  private async answer(command: string, params: BoxParams, fate: Fate): Promise<string> {
    await this.meet(fate)
    if (typeof fate === 'number') return JSON.stringify({ status: fate, message: `Status ${fate}` })
    if (this.now() < this.notBefore) return JSON.stringify({ status: 406, message: 'Too many requests' })
    if (!this.hasSession() || this.session?.guid !== params.guid) return JSON.stringify({ status: 401, message: 'No such GUID' })
    this.session.usedAt = this.now()
    const isParked = command === 'realtraffic_parked_traffic'
    const inBox = (isParked ? this.parked : this.moving).filter(
      ({ lat, lon }) => lat >= params.latMin && lat <= params.latMax && lon >= params.lonMin && lon <= params.lonMax,
    )
    const recordOf = isParked ? parkedRecord : movingRecord
    const records = inBox.map((aircraft) => [hexOf(aircraft), recordOf(aircraft, (aircraft.seenAt ?? this.now()) / 1000)])
    return this.sendAnswer(fate, JSON.stringify({ status: 200, rrl: this.rrl, data: Object.fromEntries(records) }))
  }

  private async signOut(guid: string): Promise<void> {
    this.note('realtraffic_deauth', undefined)
    const fate = await this.fateOf('realtraffic_deauth')
    await this.meet(fate)
    this.released.push(guid)
    if (this.session?.guid === guid) this.session = null
    this.sendAnswer(fate, undefined)
  }
}

/** The aircraft's hex id, or a made-up one, the same for a callsign each time */
function hexOf({ callsign, hex }: PretendAircraft): string {
  if (hex) return hex
  return [...callsign].map((letter) => letter.charCodeAt(0).toString(16)).join('').slice(-8)
}

function movingRecord(aircraft: PretendAircraft, seenAtSeconds: number): (string | number | null)[] {
  const { callsign, lat, lon, speed = 200 } = aircraft
  return [hexOf(aircraft), lat, lon, 90, 1000, speed, '1200', 'P', 'B738', '', seenAtSeconds, '', '', callsign, 0, 0, '']
}

function parkedRecord({ callsign, lat, lon }: PretendAircraft, movedAtSeconds: number): (string | number | null)[] {
  return [lat, lon, 'KTST_1', 'B738', '', movedAtSeconds, callsign, 90]
}
