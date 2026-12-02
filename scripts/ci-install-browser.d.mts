type MaybePromise<T> = T | Promise<T>
export interface CiBrowserOperations {
  install(withDeps: boolean): MaybePromise<void>
  probe(): MaybePromise<void>
  refreshFonts(): MaybePromise<void>
  rememberFonts(): MaybePromise<void>
  warn?(message: string): void
}
export function prepareCiBrowser(operations: CiBrowserOperations): Promise<'fast' | 'fallback'>
