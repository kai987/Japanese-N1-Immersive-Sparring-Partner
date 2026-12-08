export type LabBrowserName = 'chromium' | 'firefox' | 'webkit'
export interface LabBrowserPreparationOptions {
  install: (engines: LabBrowserName[], withDeps: boolean) => void | Promise<void>
  probe: (engine: LabBrowserName) => void | Promise<void>
  warn?: (message: string) => void
}
export interface LabBrowserPreparationResult {
  mode: 'fast' | 'fallback'
  engines: LabBrowserName[]
  fallback: LabBrowserName[]
}
/** The runtime validates untrusted engine selections before installation. */
export function prepareLabBrowsers(
  engines: readonly string[],
  options: LabBrowserPreparationOptions,
): Promise<LabBrowserPreparationResult>
