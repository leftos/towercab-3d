/** Counts how often the converted files were cleared, and holds back what must not run while the host deletes them */
export class CacheGeneration {
  private count = 0
  private deletion: Promise<void> | null = null

  /** How often the files were cleared so far; an answer is used only under the generation it was asked in */
  get current(): number {
    return this.count
  }

  get isDeleting(): boolean {
    return this.deletion !== null
  }

  raise(): void {
    this.count++
  }

  /**
   * Run a deletion of the files once `before` and an earlier deletion have settled
   *
   * @param before - What must come first; its failure does not keep the files
   * @param deleteFiles - Has the host delete the files
   */
  async run(before: Promise<void>, deleteFiles: () => Promise<void>): Promise<void> {
    const deletion = Promise.allSettled([this.deletion, before]).then(deleteFiles)
    this.deletion = deletion
    try {
      await deletion
    } finally {
      if (this.deletion === deletion) this.deletion = null
    }
  }

  /** Resolves once no deletion runs, however it ended */
  async deletionEnded(): Promise<void> {
    while (this.deletion) await Promise.allSettled([this.deletion])
  }
}
