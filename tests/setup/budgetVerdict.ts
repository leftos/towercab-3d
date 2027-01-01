/** What one test, or the suite hooks between two tests, did. */
export interface Work {
  /** Project modules evaluated for the first time */
  modules: number
  /** Files Node read from packages */
  packageFiles: number
  /** vi.setSystemTime calls; judged for suite hooks only */
  clockSteps: number
}

/** Each lies between the most the suite does today and the least a load-sized piece of work does. */
export const WORK_LIMITS: Readonly<Work> = { modules: 60, packageFiles: 500, clockSteps: 1000 }

/** A line naming the work when any count is over its limit, else null. */
export function overLimit(what: string, work: Work): string | null {
  const over = (Object.keys(WORK_LIMITS) as (keyof Work)[]).some((key) => work[key] > WORK_LIMITS[key])
  if (!over) return null
  return `${what}: ${work.modules} modules first loaded, ${work.packageFiles} package files read, ${work.clockSteps} clock steps`
}

/** @throws Error when there is a problem. The figures are counts, the same on every machine, so CI fails too. */
export function judgeHookBudget(problems: readonly string[]): void {
  if (problems.length === 0) return
  throw new Error(`Load-sized work under a hook or test timeout; move it to the file's top level: ${problems.join('; ')}`)
}
