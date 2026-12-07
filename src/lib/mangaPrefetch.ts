/** A single optional next-page prefetch must not compete with a metered,
 * slow, offline or background browsing session. Unknown connection is fine. */
export const mangaPrefetchDelay = 200
export interface MangaPrefetchConditions {
  online: boolean
  visible: boolean
  connection?: { saveData?: boolean; effectiveType?: string }
}
export function allowMangaPrefetch({ online, visible, connection }: MangaPrefetchConditions): boolean {
  return online && visible && !connection?.saveData &&
    !['slow-2g', '2g', '3g'].includes(connection?.effectiveType ?? '')
}
