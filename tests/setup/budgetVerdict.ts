/**
 * Judges what hookBudget found in one test file. The figures are CPU milliseconds, read for the whole process where
 * Node has no thread figure, so a slow shared runner can pass the budget with no fault in the code: under CI they
 * are logged and fail nothing.
 *
 * @param problems one line for each piece of work over the budget, with its figure
 * @param budgetMs the CPU budget the lines were judged against
 * @param ci the CI environment variable; unset or empty outside CI
 * @throws Error when there is a problem and CI is not set
 */
export function judgeHookBudget(problems: readonly string[], budgetMs: number, ci: string | undefined): void {
  if (problems.length === 0) return
  const message =
    `Load-sized work under a hook or test timeout (budget ${budgetMs} ms thread CPU); ` +
    `move it to the file's top level: ${problems.join('; ')}`
  if (!ci) throw new Error(message)
  console.warn(`hookBudget (not failing under CI): ${message}`)
}
