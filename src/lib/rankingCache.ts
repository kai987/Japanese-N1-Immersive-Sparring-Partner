/** Bounds on retained ranking entries, row references and UTF-16 key units.
 * These are logical limits, not byte estimates of a particular JS runtime.
 * Large queries still execute exactly; only their caching is optional. */
export const searchRankingBudget = { entries: 12, rows: 2048, textUnits: 4096, maxKeyUnits: 256 } as const
type Entry<T> = { value: T; rows: number }
export class RankingCache<T> {
  private entries = new Map<string, Entry<T>>()
  private rows = 0
  private units = 0

  get(key: string): T | undefined {
    const hit = this.entries.get(key)
    if (!hit) return undefined
    this.entries.delete(key)
    this.entries.set(key, hit)
    return hit.value
  }

  private remove(key: string) {
    const old = this.entries.get(key)
    if (!old) return
    this.rows -= old.rows
    this.units -= key.length
    this.entries.delete(key)
  }

  set(key: string, value: T, rows: number) {
    this.remove(key)
    if (!Number.isSafeInteger(rows) || rows < 0 || rows > searchRankingBudget.rows ||
      key.length > searchRankingBudget.maxKeyUnits) return
    while (this.entries.size >= searchRankingBudget.entries ||
      this.rows + rows > searchRankingBudget.rows || this.units + key.length > searchRankingBudget.textUnits) {
      const oldest = this.entries.keys().next()
      if (oldest.done) break
      this.remove(oldest.value)
    }
    this.entries.set(key, { value, rows })
    this.rows += rows
    this.units += key.length
  }

  clear() { this.entries.clear(); this.rows = 0; this.units = 0 }
  stats() { return { entries: this.entries.size, rows: this.rows, textUnits: this.units } }
}
