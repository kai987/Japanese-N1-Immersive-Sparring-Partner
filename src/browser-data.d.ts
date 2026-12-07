declare module 'virtual:n1-catalog' {
  const catalog: import('./lib/lessonDataTypes.ts').BrowserCatalog
  export default catalog
}
declare module 'virtual:n1-data-assets' {
  const assets: { lessons: Record<string, string>; searchIndex: string; searchIndexSha256: string; noteSearchIndex: string; noteSearchSha256: string; audioScopes: Record<string, string> }
  export default assets
}
declare module 'virtual:n1-audio-client' {
  const audio: import('./lib/audioClientTypes.ts').ClientAudioAvailability
  export default audio
}
declare module 'virtual:n1-compound-catalog' {
  const catalog: import('./lib/compoundCatalog.ts').CompoundCatalogEntry[]
  export default catalog
}

declare module 'virtual:manga-shelf-covers' {
  const thumbnails: Record<string, string>
  export default thumbnails
}
