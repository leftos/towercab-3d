/**
 * Counts how often the page dropped the converted models it knew, because their files were cleared or the cache
 * folder changed, and holds back what must not run while the host deletes them
 */
export class CacheGeneration {
  private count = 0
  private deletion: Promise<void> | null = null
  /** The host's own number when last heard; it is compared, and never counted with */
  private hostNumber: number | null = null
  /** The count when the list of converted models was last asked for */
  private listedAt: number | null = null

  /** How often the models were dropped so far; an answer is used only under the generation it was asked in */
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
   * Take a number of the host as heard
   *
   * @param number - Undefined from a host that sends none
   * @param firstIsNews - Whether the first number ever heard tells of a change too
   * @returns Whether the page must drop its models for it. A clear of its own that still runs has dropped them already.
   */
  isNews(number: number | undefined, firstIsNews: boolean): boolean {
    if (number === undefined || number === this.hostNumber) return false
    const isFirst = this.hostNumber === null
    this.hostNumber = number
    return (firstIsNews || !isFirst) && !this.isDeleting
  }

  /** Note that the list of converted models is asked for now. Returns the generation it is of. */
  startList(): number {
    this.listedAt = this.count
    return this.count
  }

  /** Whether the list has been asked for since the models were last dropped */
  get isListed(): boolean {
    return this.listedAt === this.count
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
