import { memo, useSyncExternalStore, type ReactNode } from 'react'
import { audioId, hasJapaneseText, splitAudioSentences } from '../lib/audioText'
import { jlptUrl } from '../lib/audioClientTypes'
import { audioPlaybackUrl } from '../lib/audioClient'
import { audioStatus, subscribeAudio, toggleAudio } from '../lib/audioPlayer'
import { useAudioRecording } from './AudioScope'

const idle = () => 'idle' as const
export const AudioButton = memo(function AudioButton({ text, speechText }: { text: string; speechText?: string }) {
  const id = audioId(speechText || text)
  const { recording, loading: metadataLoading, failed: metadataFailed } = useAudioRecording(id)
  const status = useSyncExternalStore(subscribeAudio, () => audioStatus(id), idle)
  const primary = jlptUrl(recording)
  const duration = recording?.jlpt?.duration ?? recording?.duration ?? 0
  const available = duration > 0
  const busy = status === 'loading' || metadataLoading
  const active = busy || status === 'playing'
  const action = active ? '一時停止' : status === 'paused' ? '再開' : status === 'error' ? '再試行' : '再生'
  return <span className={'audio-control' + (available ? '' : ' audio-unavailable')}>
    <button type="button" className={`audio-play-button ${status}`} data-audio-id={id} data-audio-duration={duration} data-audio-provider={primary ? 'jlpt' : recording?.provider ?? 'local'}
      disabled={!available} aria-label={available ? `${text}を${action}` : metadataLoading || metadataFailed ? `${text}の音声情報を確認中です` : `${text}の音声は準備中です`} aria-pressed={available && active} aria-busy={busy}
      title={available ? `${action} · AivisSpeech / morioki（ノーマル）` : metadataLoading || metadataFailed ? '音声情報を確認中です' : '音声は準備中です'}
      onClick={event => { event.stopPropagation(); if (recording) void toggleAudio(id, audioPlaybackUrl(id, recording, import.meta.env.BASE_URL), primary) }}>
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
        {busy ? <circle className="audio-loading-ring" cx="12" cy="12" r="7" strokeDasharray="30 14" /> : active ? <><path d="M8 6v12M16 6v12" strokeWidth="3" /></> : <><path d="m11 4-5 4H3v8h3l5 4V4Z"/><path d="M15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></>}
      </svg>
    </button>
    {!available && !metadataLoading && !metadataFailed ? <span className="audio-pending-label">待配音</span> : null}
    {status === 'error' ? <span className="audio-play-error" role="status">音声を読み込めません。ボタンで再試行できます。</span> : null}
  </span>
})

export const SentenceAudio = memo(function SentenceAudio({ text, renderText = plainText, japaneseOnly = false }: { text: string; renderText?: (text: string, start: number) => ReactNode; japaneseOnly?: boolean }) {
  let cursor = 0
  return <>{splitAudioSentences(text).map((sentence, index) => {
    const start = text.indexOf(sentence, cursor)
    cursor = start + sentence.length
    const speak = !japaneseOnly || hasJapaneseText(sentence)
    return <span className={`spoken-sentence ${speak ? 'has-audio' : ''}`} key={`${index}-${sentence}`}><span className="spoken-text">{renderText(sentence, start)}</span>{speak ? <AudioButton text={sentence} /> : null}</span>
  })}</>
})
function plainText(text: string) { return text }
