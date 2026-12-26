import { describe, expect, it } from 'vitest'
import { InsetTurns } from '@/utils/insetTurns'

interface FakeInset {
  cap: number
  workMs: number
  asking: boolean
  drewAt: number | null
  dueSinceFrame: number | null
  draws: number
  longestWait: number
}

interface Load {
  mainMs: number
  insetMs: number
}

const BUSY: Load = { mainMs: 10, insetMs: 8 }
const QUIET: Load = { mainMs: 2, insetMs: 2 }
const MINUTE = 60_000

/** One page thread on a fake clock: each screen refresh draws the main view, then every inset that is due and may. */
class FakePage {
  time = 1000
  frame = 0
  mainMs = 0
  /** What the interpolation loop of each window takes on every refresh, and reports */
  tickMs = 0
  /** What else the page thread does on every refresh, which nobody reports */
  unreportedMs = 0
  isMainDrawing = true
  asks = 0
  refusals = 0
  mostDrawsInAFrame = 0
  readonly switches: { at: number; on: boolean }[] = []
  readonly insets = new Map<string, FakeInset>()
  readonly turns = new InsetTurns(() => this.time)
  private mainDrewAt: number | null = null
  private drawsInFrame = 0

  constructor(
    readonly screenHz: number,
    readonly mainCap: number,
  ) {}

  add(count: number, cap: number) {
    for (let i = 0; i < count; i++) {
      const id = `inset-${this.insets.size + 1}`
      this.insets.set(id, {
        cap,
        workMs: 0,
        asking: true,
        drewAt: null,
        dueSinceFrame: null,
        draws: 0,
        longestWait: 0,
      })
    }
  }

  setLoad(load: Load) {
    this.mainMs = load.mainMs
    for (const inset of this.insets.values()) inset.workMs = load.insetMs
  }

  inset(id: string): FakeInset {
    const inset = this.insets.get(id)
    if (!inset) throw new Error(`no ${id}`)
    return inset
  }

  remove(id: string) {
    this.insets.delete(id)
    this.turns.leave(id)
  }

  resetCounts() {
    this.asks = 0
    this.refusals = 0
    this.mostDrawsInAFrame = 0
    for (const inset of this.insets.values()) Object.assign(inset, { draws: 0, longestWait: 0 })
  }

  runFor(ms: number) {
    const end = this.time + ms
    while (this.time < end) this.tick()
  }

  runFrames(count: number) {
    const end = this.frame + count
    while (this.frame < end) this.tick()
  }

  runUntil(on: boolean, limitMs: number) {
    const end = this.time + limitMs
    while (this.turns.state().on !== on) {
      if (this.time >= end) throw new Error(`turns did not go ${on ? 'on' : 'off'} within ${limitMs} ms`)
      this.tick()
    }
  }

  private isDue(drewAt: number | null, cap: number): boolean {
    return drewAt === null || cap === 0 || this.time - drewAt >= 1000 / cap - 1
  }

  private tick() {
    const refreshMs = 1000 / this.screenHz
    const start = this.time
    if (this.isMainDrawing && this.isDue(this.mainDrewAt, this.mainCap)) this.drawMain(start)
    for (const [id, inset] of this.insets) {
      if (inset.asking) this.askFor(id, inset, start)
    }
    this.time += this.tickMs * (this.insets.size + 1) + this.unreportedMs
    this.time = start + Math.max(1, Math.ceil((this.time - start) / refreshMs - 1e-6)) * refreshMs
    const { on } = this.turns.state()
    if (on !== (this.switches.at(-1)?.on ?? false)) this.switches.push({ at: this.time, on })
  }

  private drawMain(start: number) {
    this.mainDrewAt = start
    this.time += this.mainMs
    this.turns.mainFrame(this.mainMs, this.mainCap, this.tickMs)
    this.frame++
    this.drawsInFrame = 0
  }

  private askFor(id: string, inset: FakeInset, start: number) {
    if (inset.drewAt !== null && inset.cap > 0 && start - inset.drewAt < 1000 / inset.cap - 1) return
    inset.dueSinceFrame ??= this.frame
    this.asks++
    const mayDraw = this.turns.request(id)
    inset.longestWait = Math.max(inset.longestWait, this.frame - inset.dueSinceFrame)
    if (!mayDraw) {
      this.refusals++
      return
    }
    inset.drewAt = start
    inset.dueSinceFrame = null
    inset.draws++
    this.drawsInFrame++
    this.mostDrawsInAFrame = Math.max(this.mostDrawsInAFrame, this.drawsInFrame)
    this.time += inset.workMs
    this.turns.drew(id, inset.workMs, inset.cap, this.tickMs)
  }
}

interface Screen {
  hz: number
  cap: number
  insets: number
  /** The insets' own cap, the main view's when left out */
  insetCap?: number
}

function pageWith(screen: Screen, load: Load): FakePage {
  const page = new FakePage(screen.hz, screen.cap)
  page.add(screen.insets, screen.insetCap ?? screen.cap)
  page.setLoad(load)
  return page
}

/** Four insets (or as many as given) on a 60 Hz screen, taking turns. */
function busyPage(insets = 4): FakePage {
  const page = pageWith({ hz: 60, cap: 60, insets }, BUSY)
  page.runUntil(true, 5000)
  page.runFrames(10)
  page.resetCounts()
  return page
}

const longestWaits = (page: FakePage) => [...page.insets.values()].map((inset) => inset.longestWait)
const waitLimit = (active: number) => Math.ceil(active / 2) + 1

/** Makes everything fit from now on, and measures how long turns stay on. */
function timeToGoOff(page: FakePage): number {
  page.setLoad(QUIET)
  const quietAt = page.time
  page.runUntil(false, 60_000)
  return page.time - quietAt
}

describe('InsetTurns switching on', () => {
  it.each([
    { name: 'a quiet field that keeps up', screen: { hz: 60, cap: 60, insets: 4 }, load: { mainMs: 6, insetMs: 2 } },
    { name: 'two insets, however slow', screen: { hz: 60, cap: 60, insets: 2 }, load: { mainMs: 20, insetMs: 20 } },
    { name: 'a cap of 30 that 25 ms fits', screen: { hz: 60, cap: 30, insets: 4 }, load: { mainMs: 5, insetMs: 5 } },
    { name: '70 fps on a 144 Hz screen', screen: { hz: 144, cap: 0, insets: 4 }, load: { mainMs: 3.2, insetMs: 2.6 } },
    {
      name: 'main and insets at 30 fps that 28 ms fits',
      screen: { hz: 240, cap: 30, insets: 4 },
      load: { mainMs: 8, insetMs: 5 },
    },
    { name: 'late frames that all fit', screen: { hz: 48, cap: 60, insets: 4 }, load: { mainMs: 3, insetMs: 1.5 } },
  ])('never takes turns with $name', ({ screen, load }) => {
    const page = pageWith(screen, load)
    page.runFor(MINUTE)
    expect(page.turns.state()).toMatchObject({ on: false, switches: 0, active: screen.insets })
    expect(page.asks).toBeGreaterThan(0)
    expect(page.refusals).toBe(0)
  })

  it('takes turns with a cap of 30 when drawing everything needs 45 ms', () => {
    const page = pageWith({ hz: 60, cap: 30, insets: 4 }, { mainMs: 9, insetMs: 9 })
    page.runFor(MINUTE)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1, fullMs: 45 })
  })

  it('counts insets at 60 fps twice for a main view at 30', () => {
    const page = pageWith({ hz: 240, cap: 30, insetCap: 60, insets: 4 }, { mainMs: 8, insetMs: 5 })
    page.runFor(MINUTE)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1, fullMs: 48 })
  })

  it('goes on for a page below four frames a second, and starves none of six insets', () => {
    const page = pageWith({ hz: 60, cap: 60, insets: 6 }, { mainMs: 60, insetMs: 40 })
    page.runUntil(true, 20_000)
    page.runFrames(10)
    page.resetCounts()
    page.runFrames(300)
    for (const wait of longestWaits(page)) expect(wait).toBeLessThanOrEqual(waitLimit(6))
    expect(page.mostDrawsInAFrame).toBe(2)
  })

  it('goes on two seconds into the overload, once three seconds have passed since the last inset joined', () => {
    const page = pageWith({ hz: 60, cap: 60, insets: 4 }, QUIET)
    page.runFor(20_000)
    page.setLoad(BUSY)
    const overloadedAt = page.time
    page.runUntil(true, 10_000)
    expect(page.time - overloadedAt).toBeGreaterThanOrEqual(2000)

    const joining = pageWith({ hz: 60, cap: 60, insets: 3 }, BUSY)
    joining.runFor(2500)
    joining.add(1, 60)
    joining.setLoad(BUSY)
    const joinedAt = joining.time
    joining.runUntil(true, 10_000)
    expect(joining.time - joinedAt).toBeGreaterThanOrEqual(3000)
  })

  it.each([
    { name: 'off and quiet', load: QUIET, on: false, stallMs: 500 },
    { name: 'on and busy', load: BUSY, on: true, stallMs: 500 },
    {
      name: 'on and busy, the whole page still for longer than an inset stays active',
      load: BUSY,
      on: true,
      stallMs: 2500,
    },
  ])('does not switch over one stall while $name', ({ load, on, stallMs }) => {
    const page = pageWith({ hz: 60, cap: 60, insets: 4 }, load)
    page.runFor(20_000)
    const before = page.turns.state().switches
    page.time += stallMs
    page.runFor(20_000)
    expect(page.turns.state()).toMatchObject({ on, switches: before })
  })
})

describe('InsetTurns counting the interpolation loops', () => {
  /** A main view capped at 30 that is late at 50 ms a frame, although all drawing takes 23.8 ms. */
  function latePage(): FakePage {
    const page = pageWith({ hz: 60, cap: 30, insets: 4 }, { mainMs: 7.8, insetMs: 4 })
    page.unreportedMs = 20
    page.runFor(MINUTE)
    return page
  }

  it('never takes turns when the main view is late over work that nobody reports', () => {
    const page = latePage()
    expect(page.turns.state().mainIntervalMs).toBeCloseTo(50)
    expect(page.turns.state().fullMs).toBeCloseTo(23.8)
    expect(page.turns.state()).toMatchObject({ on: false, switches: 0 })
  })

  it('goes on within two to three seconds when five loops of 4 ms are what makes the main view late', () => {
    const page = latePage()
    page.unreportedMs = 0
    page.tickMs = 4
    const loopsAt = page.time
    page.runUntil(true, 3000)
    expect(page.time - loopsAt).toBeGreaterThanOrEqual(2000)
    expect(page.turns.state().fullMs).toBeCloseTo(43.8)
  })

  it('never takes turns when drawing and loops fit together', () => {
    const page = pageWith({ hz: 60, cap: 60, insets: 3 }, { mainMs: 4, insetMs: 3 })
    page.tickMs = 0.2
    page.runFor(MINUTE)
    expect(page.turns.state()).toMatchObject({ on: false, switches: 0 })
    expect(page.refusals).toBe(0)
  })

  it('stays on while drawing fits at 0.6 of the target but the loops bring it to 0.9, and goes off at 0.7', () => {
    const targetMs = 1000 / 60
    const page = busyPage()
    page.setLoad({ mainMs: 0.12 * targetMs, insetMs: 0.12 * targetMs })
    page.tickMs = 0.06 * targetMs
    page.runFor(MINUTE)
    expect(page.turns.state().fullMs).toBeCloseTo(0.9 * targetMs)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1 })

    page.tickMs = 0.02 * targetMs
    const fitsAt = page.time
    page.runUntil(false, 10_000)
    expect(page.time - fitsAt).toBeGreaterThanOrEqual(5000)
    expect(page.turns.state().fullMs).toBeCloseTo(0.7 * targetMs)
  })

  it('counts half the drawing and the whole loop of an inset capped at 15 under a main view at 30', () => {
    const page = pageWith({ hz: 60, cap: 30, insets: 4 }, { mainMs: 5, insetMs: 4 })
    page.inset('inset-4').cap = 15
    page.tickMs = 0.5
    page.runFor(5000)
    expect(page.turns.state().fullMs).toBeCloseTo(5 + 3 * 4 + 4 / 2 + 5 * 0.5)
  })
})

describe('InsetTurns while on', () => {
  it.each([
    { insets: 4, share: 1 / 2 },
    { insets: 3, share: 2 / 3 },
    { insets: 6, share: 1 / 3 },
  ])('draws two of $insets insets per main frame, each its share', ({ insets, share }) => {
    const page = busyPage(insets)
    page.runFrames(600)
    expect(page.mostDrawsInAFrame).toBe(2)
    for (const inset of page.insets.values()) expect(Math.abs(inset.draws - 600 * share)).toBeLessThanOrEqual(1)
  })

  it('stays on for ten minutes of the same load', () => {
    const page = busyPage()
    page.runFor(10 * MINUTE)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1 })
  })

  it.each([3, 4, 6])('starves none of %i insets when one is capped at 30', (insets) => {
    const page = busyPage(insets)
    page.inset('inset-2').cap = 30
    page.runFrames(600)
    for (const wait of longestWaits(page)) expect(wait).toBeLessThanOrEqual(waitLimit(insets))
    expect(page.mostDrawsInAFrame).toBe(2)
  })

  it('lets every inset draw 1000 ms after the main view stopped, and takes turns again when it returns', () => {
    const page = busyPage()
    page.isMainDrawing = false
    page.runFor(700)
    page.resetCounts()
    page.runFor(200)
    expect(page.refusals).toBe(page.asks)

    page.runFor(200)
    page.resetCounts()
    page.runFor(5000)
    expect(page.asks).toBeGreaterThan(0)
    expect(page.refusals).toBe(0)

    page.isMainDrawing = true
    page.runFrames(1)
    page.resetCounts()
    page.runFrames(100)
    expect(page.mostDrawsInAFrame).toBe(2)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1 })
  })

  it.each([
    { name: 'leaves', change: (page: FakePage) => page.remove('inset-3') },
    {
      name: 'stops asking',
      change: (page: FakePage) => {
        page.inset('inset-3').asking = false
      },
    },
    {
      name: 'reloads under the same id',
      change: (page: FakePage) => {
        const inset = page.inset('inset-3')
        inset.asking = false
        page.runFor(600)
        Object.assign(inset, { asking: true, drewAt: null, dueSinceFrame: null })
      },
    },
  ])('keeps everyone waiting no longer than their turn when one $name', ({ change }) => {
    for (let offset = 0; offset < 4; offset++) {
      const page = busyPage()
      page.runFrames(offset)
      change(page)
      page.runFrames(200)
      for (const wait of longestWaits(page)) expect(wait).toBeLessThanOrEqual(waitLimit(4))
      expect(page.turns.state().on).toBe(true)
    }
  })

  it('stays on when the cap of all three insets changes within one frame', () => {
    const page = busyPage(3)
    for (const inset of page.insets.values()) inset.cap = 30
    page.runFor(20_000)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1 })
  })

  it('stays on when one of three insets leaves and joins again within 500 ms', () => {
    const page = busyPage(3)
    page.remove('inset-3')
    page.runFor(450)
    page.add(1, 60)
    page.setLoad(BUSY)
    page.runFor(20_000)
    expect(page.turns.state()).toMatchObject({ on: true, switches: 1, active: 3 })
  })

  it('counts an inset that vanished at 300 ms a frame for two seconds more', () => {
    const page = pageWith({ hz: 60, cap: 60, insets: 4 }, { mainMs: 100, insetMs: 100 })
    page.runUntil(true, 20_000)
    page.runFrames(10)
    page.inset('inset-3').asking = false
    page.runFor(1200)
    expect(page.turns.state()).toMatchObject({ on: true, active: 4 })
    page.runFor(1200)
    expect(page.turns.state()).toMatchObject({ on: true, active: 3 })
  })
})

describe('InsetTurns switching off', () => {
  it('goes off five seconds after everything fits again', () => {
    const page = busyPage()
    page.runFor(20_000)
    page.setLoad(QUIET)
    const quietAt = page.time
    page.runUntil(false, 10_000)
    expect(page.time - quietAt).toBeGreaterThanOrEqual(5000)
  })

  it('stays on for ten seconds although everything fits sooner', () => {
    const page = pageWith({ hz: 60, cap: 60, insets: 4 }, BUSY)
    page.runUntil(true, 5000)
    const onAt = page.time
    page.setLoad(QUIET)
    page.runUntil(false, 20_000)
    expect(page.time - onAt).toBeGreaterThanOrEqual(10_000)
  })

  it('grants every ask at once when two insets are left, and goes off after a second of it', () => {
    const page = busyPage(3)
    page.remove('inset-1')
    page.resetCounts()
    page.runFor(900)
    expect(page.asks).toBeGreaterThan(0)
    expect(page.turns.state()).toMatchObject({ on: true, active: 2 })
    page.runFor(200)
    expect(page.turns.state()).toMatchObject({ on: false, active: 2 })
    expect(page.refusals).toBe(0)
  })

  it('keeps the first wait when an inset is closed and opened again five times under load', () => {
    const page = busyPage(3)
    for (let time = 0; time < 5; time++) {
      page.remove('inset-3')
      page.runFor(1500)
      expect(page.turns.state().on).toBe(false)
      page.add(1, 60)
      page.setLoad(BUSY)
      page.runFor(10_500)
      expect(page.turns.state().on).toBe(true)
    }
    page.runFor(20_000)
    expect(timeToGoOff(page)).toBeLessThan(10_000)
  })

  it('waits longer to go off when the load swings, and so switches seldom', () => {
    const page = pageWith({ hz: 60, cap: 60, insets: 4 }, BUSY)
    for (let stretch = 0; stretch < 75; stretch++) {
      page.setLoad(stretch % 2 === 0 ? BUSY : QUIET)
      page.runFor(8000)
    }
    const text = page.switches.map(({ at, on }) => `${on ? 'on' : 'off'} ${Math.round(at / 100) / 10}`).join(', ')
    expect(
      page.switches.slice(0, 3).map(({ on }) => on),
      text,
    ).toEqual([true, false, true])
    expect(page.switches.length, text).toBeLessThan(8)
  })

  it('returns to the first wait after 120 s with turns off, not after 120 s with turns on', () => {
    const page = busyPage()
    page.runFor(20_000)
    expect(timeToGoOff(page)).toBeLessThan(10_000)

    page.setLoad(BUSY)
    page.runUntil(true, 25_000)
    page.runFor(130_000)
    expect(timeToGoOff(page)).toBeGreaterThanOrEqual(10_000)

    page.runFor(130_000)
    page.setLoad(BUSY)
    page.runUntil(true, 25_000)
    page.runFor(20_000)
    expect(timeToGoOff(page)).toBeLessThan(10_000)
  })
})
