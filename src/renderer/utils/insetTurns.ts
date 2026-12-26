import {
  INSET_TURNS_ACTIVE_MS,
  INSET_TURNS_DRAWS_PER_FRAME,
  INSET_TURNS_DUE_SHARE,
  INSET_TURNS_FEW_WAIT_MS,
  INSET_TURNS_GIVE_UP_MS,
  INSET_TURNS_HOLD_MS,
  INSET_TURNS_INTERVAL_SAMPLES,
  INSET_TURNS_JOIN_SETTLE_MS,
  INSET_TURNS_LATE_FACTOR,
  INSET_TURNS_LATE_WINDOW_MS,
  INSET_TURNS_MAIN_GAP_MS,
  INSET_TURNS_OFF_SHARE,
  INSET_TURNS_OFF_WAIT_MAX_MS,
  INSET_TURNS_OFF_WAIT_MS,
  INSET_TURNS_OFF_WAIT_RESET_MS,
  INSET_TURNS_ON_SHARE,
  INSET_TURNS_ON_WAIT_MS,
  INSET_TURNS_RELAPSE_MS,
  INSET_TURNS_RULE_INTERVAL_MS,
  INSET_TURNS_TARGET_FPS_MAX,
  INSET_TURNS_WORK_SAMPLES,
  INSET_TURNS_WORK_SAMPLES_MIN,
} from '@/constants'

/** What the arbiter knows at one moment, for the dev harness and the measuring script. */
export interface InsetTurnsState {
  /** Whether insets take turns */
  on: boolean
  /** Insets that asked to draw within the last two seconds */
  active: number
  /**
   * Estimated work, in milliseconds, of a main frame in which every inset draws, with one run of each window's
   * interpolation loop; null while unknown. A lower bound on a screen faster than the cap, where the loops run more often
   */
  fullMs: number | null
  /** Median interval of the main view's latest frames in milliseconds; null while unknown */
  mainIntervalMs: number | null
  /** Times turns went on or off so far */
  switches: number
}

/** The latest values of a series, each with its time, in a buffer of fixed size. */
class SampleRing {
  private readonly times: Float64Array
  private readonly values: Float64Array
  private count = 0

  constructor(size: number) {
    this.times = new Float64Array(size)
    this.values = new Float64Array(size)
  }

  push(time: number, value: number): void {
    const slot = this.count % this.values.length
    this.times[slot] = time
    this.values[slot] = value
    this.count++
  }

  /** Median of the values kept from `since` on, or null with fewer than `atLeast` of them. */
  median(since: number, atLeast: number): number | null {
    const kept = Math.min(this.count, this.values.length)
    const recent = this.values.slice(0, kept).filter((_value, slot) => this.times[slot] >= since)
    if (recent.length < atLeast) return null
    recent.sort()
    const middle = recent.length >> 1
    return recent.length % 2 === 1 ? recent[middle] : (recent[middle - 1] + recent[middle]) / 2
  }

  medianOfAll(atLeast: number): number | null {
    return this.median(Number.NEGATIVE_INFINITY, atLeast)
  }
}

/** What one window costs the page thread: drawing its view, and running its interpolation loop whether it draws or not. */
class WindowCost {
  private readonly work = new SampleRing(INSET_TURNS_WORK_SAMPLES)
  private readonly ticks = new SampleRing(INSET_TURNS_WORK_SAMPLES)

  push(time: number, workMs: number, tickMs: number): void {
    this.work.push(time, workMs)
    this.ticks.push(time, tickMs)
  }

  /** Median cost of a main frame in which this window draws `draws` times and its loop runs once; null while unknown. */
  perMainFrame(draws: number): number | null {
    const work = this.work.medianOfAll(INSET_TURNS_WORK_SAMPLES_MIN)
    const tick = this.ticks.medianOfAll(INSET_TURNS_WORK_SAMPLES_MIN)
    return work === null || tick === null ? null : work * draws + tick
  }
}

interface Load {
  isLate: boolean
  /** Work of a frame in which every inset draws, loops included, as a share of the target interval; null while unknown */
  fullShare: number | null
  /** False just after an inset joined, when nothing may switch */
  isSettled: boolean
}

function isOverloaded({ isLate, fullShare }: Load): boolean {
  return isLate && fullShare !== null && fullShare > INSET_TURNS_ON_SHARE
}

function fitsAgain({ fullShare }: Load): boolean {
  return fullShare !== null && fullShare <= INSET_TURNS_OFF_SHARE
}

/** Decides from the load when turns go on and off, slowly enough not to swing. */
class SwitchRule {
  on = false
  switches = 0
  private switchedAt: number | null = null
  /** When the load last ended turns; an end for want of insets does not count */
  private loadEndedAt: number | null = null
  private fewSince: number | null = null
  private overloadedSince: number | null = null
  private fitsSince: number | null = null
  private offWaitMs = INSET_TURNS_OFF_WAIT_MS

  look(now: number, load: Load): void {
    this.overloadedSince = isOverloaded(load) ? (this.overloadedSince ?? now) : null
    this.fitsSince = fitsAgain(load) ? (this.fitsSince ?? now) : null
    this.resetOffWait(now)
    if (load.isSettled && this.mayLeaveState(now)) this.switchIfDue(now)
  }

  private switchIfDue(now: number): void {
    if (this.on) {
      if (this.hasLasted(this.fitsSince, now, this.offWaitMs)) this.endForLoad(now)
    } else if (this.hasLasted(this.overloadedSince, now, INSET_TURNS_ON_WAIT_MS)) {
      this.switchOn(now)
    }
  }

  /** Notes how many insets are active; turns end, whatever the load, once they have been too few for a while. */
  countInsets(now: number, active: number): void {
    this.fewSince = active > INSET_TURNS_DRAWS_PER_FRAME ? null : (this.fewSince ?? now)
    if (this.on && this.hasLasted(this.fewSince, now, INSET_TURNS_FEW_WAIT_MS)) this.switchOff(now)
  }

  /** Leaves a stall out of the time a condition has held. */
  skip(stallMs: number): void {
    if (this.fewSince !== null) this.fewSince += stallMs
    if (this.overloadedSince !== null) this.overloadedSince += stallMs
    if (this.fitsSince !== null) this.fitsSince += stallMs
  }

  private resetOffWait(now: number): void {
    if (this.on || !this.hasLasted(this.switchedAt, now, INSET_TURNS_OFF_WAIT_RESET_MS)) return
    this.offWaitMs = INSET_TURNS_OFF_WAIT_MS
  }

  private endForLoad(now: number): void {
    this.loadEndedAt = now
    this.switchOff(now)
  }

  private switchOff(now: number): void {
    this.on = false
    this.countSwitch(now)
  }

  private switchOn(now: number): void {
    this.on = true
    if (this.loadEndedAt !== null && now - this.loadEndedAt <= INSET_TURNS_RELAPSE_MS) {
      this.offWaitMs = Math.min(this.offWaitMs * 2, INSET_TURNS_OFF_WAIT_MAX_MS)
    }
    this.countSwitch(now)
  }

  private countSwitch(now: number): void {
    this.switchedAt = now
    this.switches++
  }

  private mayLeaveState(now: number): boolean {
    return this.switchedAt === null || now - this.switchedAt >= INSET_TURNS_HOLD_MS
  }

  private hasLasted(since: number | null, now: number, ms: number): boolean {
    return since !== null && now - since >= ms
  }
}

interface Inset {
  askedAt: number
  /** The main frame during which it last asked */
  askedInFrame: number
  /** The main frames during which it drew last and the time before that; -1 for never */
  drewInFrame: number
  drewBeforeInFrame: number
  /** When the main frame before its last draw was reported, or null before the first */
  drewAfterMainAt: number | null
  /** Refused, and not drawn since */
  isWaiting: boolean
  maxFps: number
  readonly cost: WindowCost
}

/** The rate a frame rate cap stands for in the load, 0 meaning no cap. */
function countedFps(maxFps: number): number {
  return maxFps > 0 ? Math.min(maxFps, INSET_TURNS_TARGET_FPS_MAX) : INSET_TURNS_TARGET_FPS_MAX
}

/** Whether `a` waited longer than `b` since its last draw; of two that drew in the same frame, the one that had waited longer then. */
function hasWaitedLonger(a: Inset, b: Inset): boolean {
  if (a.drewInFrame !== b.drewInFrame) return a.drewInFrame < b.drewInFrame
  return a.drewBeforeInFrame < b.drewBeforeInFrame
}

/**
 * Shares the page thread between the main view and its insets: while the main view cannot keep up and drawing every
 * inset each frame is what it lacks the time for, at most two insets draw per main frame, longest waiting first.
 *
 * Whether all of them would fit again is computed from the measured work, never tried out, so the frame rate that
 * turns win back does not end them. That work counts the drawing and every window's aircraft interpolation loop, once
 * per main frame; on a screen faster than the cap a loop runs more often than that, so the figure is a lower bound.
 *
 * The main window owns the one instance; insets call it synchronously.
 */
export class InsetTurns {
  private readonly clock: () => number
  private readonly insets = new Map<string, Inset>()
  private readonly mainCost = new WindowCost()
  private readonly mainIntervals = new SampleRing(INSET_TURNS_INTERVAL_SAMPLES)
  private readonly rule = new SwitchRule()
  private mainFrameAt: number | null = null
  private lookedAt = Number.NEGATIVE_INFINITY
  private joinedAt = Number.NEGATIVE_INFINITY
  private frame = 0
  private grantsInFrame = 0
  private fullMs: number | null = null
  private mainIntervalMs: number | null = null

  /** @param clock - The time now in milliseconds, never going back. */
  constructor(clock: () => number) {
    this.clock = clock
  }

  /**
   * Reports a frame the main view drew.
   *
   * @param workMs - Time the frame took on the page thread
   * @param maxFps - The main view's frame rate cap, 0 for none
   * @param tickMs - Time the latest run of the main window's interpolation loop took
   */
  mainFrame(workMs: number, maxFps: number, tickMs: number): void {
    const now = this.clock()
    if (this.mainFrameAt !== null) this.countInterval(now, now - this.mainFrameAt)
    this.mainFrameAt = now
    this.mainCost.push(now, workMs, tickMs)
    this.frame++
    this.grantsInFrame = 0
    this.dropSilentInsets(now)
    if (now - this.lookedAt < INSET_TURNS_RULE_INTERVAL_MS) return
    this.lookedAt = now
    this.lookAtLoad(now, maxFps)
  }

  /** Whether the inset may draw now. A true answer takes one of the frame's places, so the inset must then draw. */
  request(id: string): boolean {
    const now = this.clock()
    const inset = this.insets.get(id) ?? this.join(id, now)
    inset.askedAt = now
    inset.askedInFrame = this.frame
    if (this.areTurnsTaken(now) && !this.hasPlaceFor(inset, now)) {
      inset.isWaiting = true
      return false
    }
    inset.isWaiting = false
    inset.drewBeforeInFrame = inset.drewInFrame
    inset.drewInFrame = this.frame
    inset.drewAfterMainAt = this.mainFrameAt
    this.grantsInFrame++
    return true
  }

  /**
   * Reports a frame an inset drew.
   *
   * @param id - The inset's viewport id
   * @param workMs - Time the frame took on the page thread
   * @param maxFps - The inset's frame rate cap, 0 for none
   * @param tickMs - Time the latest run of the inset window's interpolation loop took
   */
  drew(id: string, workMs: number, maxFps: number, tickMs: number): void {
    const inset = this.insets.get(id)
    if (!inset) return
    inset.maxFps = maxFps
    inset.cost.push(this.clock(), workMs, tickMs)
  }

  /** Forgets an inset that stopped drawing. */
  leave(id: string): void {
    const now = this.clock()
    if (this.insets.delete(id)) this.rule.countInsets(now, this.activeCount(now))
  }

  state(): InsetTurnsState {
    return {
      on: this.rule.on,
      active: this.activeCount(this.clock()),
      fullMs: this.fullMs,
      mainIntervalMs: this.mainIntervalMs,
      switches: this.rule.switches,
    }
  }

  private join(id: string, now: number): Inset {
    const inset: Inset = {
      askedAt: now,
      askedInFrame: this.frame,
      drewInFrame: -1,
      drewBeforeInFrame: -1,
      drewAfterMainAt: null,
      isWaiting: false,
      maxFps: 0,
      cost: new WindowCost(),
    }
    this.insets.set(id, inset)
    this.joinedAt = now
    return inset
  }

  private areTurnsTaken(now: number): boolean {
    if (!this.rule.on || this.mainFrameAt === null) return false
    return now - this.mainFrameAt < INSET_TURNS_MAIN_GAP_MS && this.activeCount(now) > INSET_TURNS_DRAWS_PER_FRAME
  }

  /** Whether a place of this main frame is left once every inset that has waited longer and will ask has one. */
  private hasPlaceFor(asker: Inset, now: number): boolean {
    let free = INSET_TURNS_DRAWS_PER_FRAME - this.grantsInFrame
    for (const other of this.insets.values()) {
      if (this.isHoldingPlace(other, now) && hasWaitedLonger(other, asker)) free--
    }
    return free > 0
  }

  /**
   * Whether an inset that has not drawn in this main frame is to be kept a place: it was refused, or it is due again.
   * A waiting inset asks on every tick, so one that let a whole main frame pass is not coming.
   */
  private isHoldingPlace(inset: Inset, now: number): boolean {
    if (inset.drewInFrame === this.frame || inset.askedInFrame < this.frame - 1) return false
    return now - inset.askedAt < INSET_TURNS_GIVE_UP_MS && (inset.isWaiting || this.isDueAgain(inset))
  }

  private isDueAgain(inset: Inset): boolean {
    if (inset.maxFps <= 0 || inset.drewAfterMainAt === null || this.mainFrameAt === null) return true
    return this.mainFrameAt - inset.drewAfterMainAt >= (INSET_TURNS_DUE_SHARE * 1000) / inset.maxFps
  }

  private countInterval(now: number, interval: number): void {
    if (interval <= INSET_TURNS_MAIN_GAP_MS) {
      this.mainIntervals.push(now, interval)
      return
    }
    // The page stood still or the main view stopped: insets could not ask meanwhile, and the load is not known.
    this.rule.skip(interval)
    for (const inset of this.insets.values()) inset.askedAt = Math.min(now, inset.askedAt + interval)
  }

  private dropSilentInsets(now: number): void {
    for (const [id, inset] of this.insets) {
      if (!this.isActive(inset, now)) this.insets.delete(id)
    }
    this.rule.countInsets(now, this.activeCount(now))
  }

  private isActive(inset: Inset, now: number): boolean {
    return now - inset.askedAt <= INSET_TURNS_ACTIVE_MS
  }

  private activeCount(now: number): number {
    let count = 0
    for (const inset of this.insets.values()) {
      if (this.isActive(inset, now)) count++
    }
    return count
  }

  private lookAtLoad(now: number, maxFps: number): void {
    const targetFps = countedFps(maxFps)
    const targetMs = 1000 / targetFps
    this.mainIntervalMs = this.mainIntervals.median(now - INSET_TURNS_LATE_WINDOW_MS, 1)
    this.fullMs = this.workOfFullFrame(targetFps)
    const hasTurnsToTake = this.insets.size > INSET_TURNS_DRAWS_PER_FRAME
    this.rule.look(now, {
      isLate:
        hasTurnsToTake && this.mainIntervalMs !== null && this.mainIntervalMs > INSET_TURNS_LATE_FACTOR * targetMs,
      fullShare: this.fullMs === null ? null : this.fullMs / targetMs,
      isSettled: now - this.joinedAt >= INSET_TURNS_JOIN_SETTLE_MS,
    })
  }

  /**
   * Work of a main frame in which every inset draws, or null while unknown. Each inset's drawing counts as often as its
   * own cap lets it draw per main frame: less than once below the main view's target rate, more than once above it. Rates
   * above `INSET_TURNS_TARGET_FPS_MAX` count as that, so faster insets on a faster screen are under-counted.
   *
   * The interpolation loop of every window counts once, whatever the cap, since it runs whether its window draws or not.
   * It runs on every screen refresh, so on a screen faster than the cap it runs more often than counted: a lower bound.
   */
  private workOfFullFrame(targetFps: number): number | null {
    let total = this.mainCost.perMainFrame(1)
    for (const inset of this.insets.values()) {
      const cost = inset.cost.perMainFrame(countedFps(inset.maxFps) / targetFps)
      if (total === null || cost === null) return null
      total += cost
    }
    return total
  }
}
