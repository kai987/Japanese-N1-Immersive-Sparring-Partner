export const JLPT: string
export function validJlptPath(text: string, path: string, sha256: string): boolean
export function findJlpt(text: string): Promise<{ provider: 'jlpt'; path: string; text: string; bytes: number; sha256: string; url: string } | undefined>
