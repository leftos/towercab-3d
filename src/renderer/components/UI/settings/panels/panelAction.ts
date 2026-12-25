/** Runs a panel action: clears the error as it starts, and writes only the problem it ends with */
export async function runPanelAction(
  setError: (error: string | null) => void,
  action: () => Promise<string | null>,
): Promise<void> {
  setError(null)
  const problem = await action()
  if (problem) setError(problem)
}

/** Starts a panel load from an effect, logging a failure under the panel's name instead of leaving it unhandled */
export function trackPanelLoad(panel: string, load: Promise<unknown>): Promise<void> {
  return load.then(
    () => undefined,
    (error: unknown) => {
      console.error(`[${panel}] Failed to load:`, error)
    },
  )
}
