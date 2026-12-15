/** A one-release handoff. Never a scheduler or a persistent opt-out. */
export function releaseAudioSource(message: string, day: string, request: { targetDate?: string; sourceCommit?: string }) {
  const markers = message.split('\n').filter(line => line.startsWith('N1-Worker-Audio:'))
  if (!markers.length) return undefined
  if (markers.length !== 1 || !/^\d{4}-\d\d-\d\d$/.test(day) || day !== request.targetDate ||
      !request.sourceCommit || !/^[a-f0-9]{40}$/.test(request.sourceCommit) ||
      markers[0] !== 'N1-Worker-Audio: ' + day + ' ' + request.sourceCommit ||
      message.split('\n')[0] !== 'content: sync N1 daily ' + day)
    throw new Error('Unbound audio handoff; reconcile the exact published request')
  return request.sourceCommit
}
