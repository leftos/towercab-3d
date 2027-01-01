/** The addresses of converted models whose last load failed, each of which is worth one more load */
export class FailedModelLoads {
  private addresses = new Set<string>()

  /** Note a failed load. Returns whether the one before it failed too. */
  failedAgain(address: string): boolean {
    if (this.addresses.has(address)) return true
    this.addresses.add(address)
    return false
  }

  succeeded(address: string): void {
    this.addresses.delete(address)
  }
}
