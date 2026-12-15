import { audioRelativePath } from './audioText.ts'

export type ClientRecording = { provider: 'daily' | 'r2' | 'jlpt' | 'local'; path: string; duration: number; jlpt?: { sha256: string; duration: number } }
export function jlptUrl(recording?: ClientRecording) {
  const sha = recording?.jlpt?.sha256
  return sha && /^[a-f0-9]{64}$/.test(sha) ? 'https://kai-jlpt-readings.kai987.workers.dev/v1/' + sha + '.mp3' : undefined
}
export interface ClientAudioIndex {
  version: 1
  complete: boolean
  verifiedAt?: string
  providers: { daily: string; r2: string; jlpt?: string }
  clips: Record<string, ClientRecording>
  pendingClips: number
  pendingByLiveUnit: Record<string, number>
}
export type ClientAudioAvailability = Omit<ClientAudioIndex, 'clips'>
export interface ClientAudioScope { version: 1; scope: string; clips: Record<string, ClientRecording> }

export function clientHostedRecording(index: ClientAudioIndex, id: string): ClientRecording | undefined {
  const recording = index.clips[id]
  return index.complete && recording?.provider !== 'local' ? recording : undefined
}
export function clientAudioPlaybackUrl(index: ClientAudioIndex, id: string, siteBase = '/'): string {
  const recording = clientHostedRecording(index, id)
  return recording && recording.provider !== 'local' ? new URL(recording.path, index.providers[recording.provider]).href : siteBase + audioRelativePath(id)
}
