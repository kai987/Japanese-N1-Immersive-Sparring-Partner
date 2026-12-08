/** Cache only the deterministic empty-schema validation of exact journal
 * bytes. Context-dependent validation still runs on the actual projection.
 * The bound counts retained IDs and encodings in UTF-16 units, not JS heap
 * bytes. Oversized/excess rows always participate in durable replay. */
export const journalValidationBudget = { entries: 12_000, textUnits: 2 * 1024 * 1024 } as const
type CheckedMutation = { encoded: string; valid: boolean }

export class JournalValidationCache {
  private entries = new Map<string, CheckedMutation>()
  private units = 0

  get(id: string, encoded: string): CheckedMutation | undefined {
    const entry = this.entries.get(id)
    return entry?.encoded === encoded ? entry : undefined
  }

  private remove(id: string) {
    const entry = this.entries.get(id)
    if (!entry) return
    this.units -= id.length + entry.encoded.length
    this.entries.delete(id)
  }

  remember(id: string, entry: CheckedMutation) {
    this.remove(id)
    const size = id.length + entry.encoded.length
    // Retain resident rows rather than evicting all useful checks on each
    // chronological scan. Nonresident rows are freshly validated.
    if (this.entries.size >= journalValidationBudget.entries ||
      size + this.units > journalValidationBudget.textUnits) return
    this.entries.set(id, entry)
    this.units += size
  }

  prune(current: { has(id: string): boolean }) {
    for (const id of this.entries.keys()) if (!current.has(id)) this.remove(id)
  }

  stats() { return { entries: this.entries.size, textUnits: this.units } }
}
