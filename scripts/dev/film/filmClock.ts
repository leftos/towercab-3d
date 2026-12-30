/**
 * The page's own clock for a render: real time while a take loads, held and stepped frame by frame while it is
 * drawn. Each function is sent to the page as its own text, so it may use nothing of this module but the others.
 */

/** The browser's own clock and queues, as the page had them before the clock was put in their place. */
export interface ClockHost {
  /** performance.now */
  now: () => number
  /** Date.now */
  date: () => number
  setTimeout: (run: () => void, ms: number) => unknown
  clearTimeout: (handle: any) => void
  requestFrame: (run: (timestamp: number) => void) => unknown
  cancelFrame: (handle: any) => void
  /** Lets the browser run what waits for no clock: promises, messages, network answers */
  turn: () => Promise<void>
  /** Reports an error a callback threw, as the browser does */
  report: (error: unknown) => void
}

export interface StepClock {
  now: () => number
  /** The time of day in whole milliseconds, on the same clock as `now` */
  date: () => number
  isHeld: () => boolean
  /** The page's setTimeout, or setInterval when it repeats */
  addTimer: (run: () => void, ms: number, repeats: boolean) => number
  removeTimer: (id: number) => void
  addFrame: (run: (timestamp: number) => void) => number
  removeFrame: (id: number) => void
  /** Stops the clock, on the next whole millisecond */
  hold: () => void
  /** Puts the held clock at a time after the hold, in milliseconds */
  stepTo: (sinceHoldMs: number) => void
  /** Runs the timers that are due, in the order of their times; one asked for meanwhile waits for the next call */
  runTimers: () => Promise<void>
  /** Runs the frame callbacks asked for so far; one asked for by them waits for the next call */
  runFrames: () => Promise<void>
  /** Lets the clock run again in real time, from where it was held */
  release: () => void
}

/** The page's timers: each on the browser's own timer while the clock runs, and run by `runDue` while it is held. */
export function clockTimers(host: ClockHost, now: () => number, isHeld: () => boolean): any {
  const timers = new Map<number, any>()
  let lastId = 0
  const fire = (timer: any): void => {
    if (timer.repeats) {
      timer.due = Math.max(timer.due, now() - ((now() - timer.due) % timer.ms)) + timer.ms
      if (!isHeld()) arm(timer)
    } else timers.delete(timer.id)
    timer.run()
  }
  const arm = (timer: any): void => {
    timer.handle = host.setTimeout(() => fire(timer), Math.max(0, timer.due - now()))
  }
  return {
    add: (run: () => void, ms: number, repeats: boolean): number => {
      if (typeof run !== 'function') throw new TypeError('the render clock runs functions only')
      const wait = Math.max(repeats ? 1 : 0, Number(ms) || 0)
      const timer = { id: ++lastId, run, ms: wait, repeats, due: now() + wait, handle: null }
      timers.set(timer.id, timer)
      if (!isHeld()) arm(timer)
      return timer.id
    },
    remove: (id: number): void => {
      const timer = timers.get(id)
      if (timer) host.clearTimeout(timer.handle)
      timers.delete(id)
    },
    park: (): void => {
      for (const timer of timers.values()) host.clearTimeout(timer.handle)
    },
    unpark: (): void => {
      for (const timer of timers.values()) arm(timer)
    },
    runDue: async (): Promise<void> => {
      // A time that is a sum of steps can miss a round one by its last digits.
      const isDue = (timer: any): boolean => timer.due <= now() + 1e-6
      const due = [...timers.values()].filter(isDue).sort((a, b) => a.due - b.due || a.id - b.id)
      for (const timer of due) {
        if (!timers.has(timer.id)) continue
        try {
          fire(timer)
        } catch (error) {
          host.report(error)
        }
        await host.turn()
      }
    },
  }
}

/** The page's frame callbacks: on the browser's own frames while the clock runs, and run by `runAsked` while it is held. */
export function clockFrames(host: ClockHost, now: () => number, isHeld: () => boolean): any {
  const frames = new Map<number, any>()
  let lastId = 0
  const arm = (id: number, frame: any): void => {
    frame.handle = host.requestFrame((timestamp) => {
      frames.delete(id)
      frame.run(timestamp + now() - host.now())
    })
  }
  return {
    add: (run: (timestamp: number) => void): number => {
      const id = ++lastId
      const frame = { run, handle: null }
      frames.set(id, frame)
      if (!isHeld()) arm(id, frame)
      return id
    },
    remove: (id: number): void => {
      const frame = frames.get(id)
      if (frame) host.cancelFrame(frame.handle)
      frames.delete(id)
    },
    park: (): void => {
      for (const frame of frames.values()) host.cancelFrame(frame.handle)
    },
    unpark: (): void => {
      for (const [id, frame] of frames) arm(id, frame)
    },
    runAsked: async (): Promise<void> => {
      for (const id of [...frames.keys()]) {
        const frame = frames.get(id)
        if (!frame) continue
        frames.delete(id)
        try {
          frame.run(now())
        } catch (error) {
          host.report(error)
        }
        await host.turn()
      }
    },
  }
}

/** A clock over the browser's own, in real time until it is held. */
export function createStepClock(host: ClockHost): StepClock {
  let offsetMs = 0
  let heldAt: number | null = null
  let holdStart = 0
  const dateBase = host.date() - host.now()
  const isHeld = (): boolean => heldAt !== null
  const now = (): number => heldAt ?? host.now() + offsetMs
  const timers = clockTimers(host, now, isHeld)
  const frames = clockFrames(host, now, isHeld)
  return {
    now,
    date: () => Math.floor(dateBase + now()),
    isHeld,
    addTimer: timers.add,
    removeTimer: timers.remove,
    addFrame: frames.add,
    removeFrame: frames.remove,
    hold: () => {
      if (heldAt !== null) throw new Error('the clock is held already')
      timers.park()
      frames.park()
      holdStart = Math.ceil(now())
      heldAt = holdStart
    },
    stepTo: (sinceHoldMs) => {
      if (heldAt === null) throw new Error('the clock is not held')
      if (holdStart + sinceHoldMs < heldAt) throw new Error('the clock cannot be stepped back')
      heldAt = holdStart + sinceHoldMs
    },
    runTimers: timers.runDue,
    runFrames: frames.runAsked,
    release: () => {
      if (heldAt === null) return
      offsetMs = heldAt - host.now()
      heldAt = null
      timers.unpark()
      frames.unpark()
    },
  }
}

/** The browser's clock and queues, taken before the page's own scripts run. */
export function clockHost(win: any): ClockHost {
  const { performance, Date: RealDate, MessageChannel } = win
  const realNow = performance.now.bind(performance)
  const channel = new MessageChannel()
  const waiting: (() => void)[] = []
  channel.port1.onmessage = () => waiting.shift()?.()
  return {
    now: realNow,
    date: () => RealDate.now(),
    setTimeout: win.setTimeout.bind(win),
    clearTimeout: win.clearTimeout.bind(win),
    requestFrame: win.requestAnimationFrame.bind(win),
    cancelFrame: win.cancelAnimationFrame.bind(win),
    turn: () =>
      new Promise((resolve) => {
        waiting.push(resolve)
        channel.port2.postMessage(null)
      }),
    report: (error) => win.reportError(error),
  }
}

/** Puts a clock in the place of the page's own: performance.now, Date, the timers and the frame callbacks. */
export function installStepClock(win: any): void {
  const RealDate = win.Date
  const host = clockHost(win)
  // The browser's Date.now is asked through the class it was taken from, which stays as it is.
  const clock = createStepClock(host)
  win.performance.now = clock.now
  win.Date = new Proxy(RealDate, {
    construct: (target, args, newTarget) => Reflect.construct(target, args.length === 0 ? [clock.date()] : args, newTarget),
    apply: () => new RealDate(clock.date()).toString(),
    get: (target, key) => (key === 'now' ? clock.date : Reflect.get(target, key)),
  })
  win.setTimeout = (run: any, ms: number, ...args: unknown[]) => clock.addTimer(args.length === 0 ? run : () => run(...args), ms, false)
  win.setInterval = (run: any, ms: number, ...args: unknown[]) => clock.addTimer(args.length === 0 ? run : () => run(...args), ms, true)
  win.clearTimeout = clock.removeTimer
  win.clearInterval = clock.removeTimer
  win.requestAnimationFrame = clock.addFrame
  win.cancelAnimationFrame = clock.removeFrame
  win.__filmClock = { ...clock, host }
}

/** The script that gives a page its clock; it has to run before every script of the page. */
export function clockScript(): string {
  const functions = [clockTimers, clockFrames, createStepClock, clockHost, installStepClock]
  return `(() => {\n${functions.map((fn) => fn.toString()).join('\n')}\ninstallStepClock(globalThis)\n})()`
}
