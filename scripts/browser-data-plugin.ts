import type { Plugin } from 'vite'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { createBrowserAudioScopes, createBrowserLessons, browserDataRoot } from './lib/browserData.ts'
import { liveUnits, liveCategories } from '../src/data/live-reaction-units.ts'
import { createLessonSearchIndex } from '../src/lib/projectSearch.ts'
import { packLessonSearchRelease, packProjectNotesIndex } from '../src/lib/searchIndexCodec.ts'
import { createCompoundCatalog, createNoteSearchData } from './lib/noteSearchData.ts'
import { createReleaseManifest, releaseManifestName } from './lib/deploymentVerification.mjs'
import { assertBrowserDataBudget } from './lib/browserDataBudget.ts'

const prefix = 'virtual:n1-'
const dataRoute = '/__n1_data/'
const script = (value: unknown) => `export default ${JSON.stringify(value)};`

export function browserDataPlugin(): Plugin {
  let data: ReturnType<typeof createBrowserLessons> | undefined
  let searchIndex: ReturnType<typeof packLessonSearchRelease> | undefined
  let audio: ReturnType<typeof createBrowserAudioScopes> | undefined
  let notes: ReturnType<typeof packProjectNotesIndex> | undefined
  let update: string | undefined
  let building = false
  let base = '/'
  let assets: { lessons: Record<string, string>; searchIndex: string; noteSearchIndex: string; audioScopes: Record<string, string> } | undefined
  const current = () => data ??= createBrowserLessons()
  const searchRelease = () => searchIndex ??= packLessonSearchRelease(createLessonSearchIndex(current().lessons, current().reviewFocusByDate))
  const currentIndex = () => searchRelease().full
  const currentAudio = () => audio ??= createBrowserAudioScopes()
  const currentNotes = () => notes ??= packProjectNotesIndex(createNoteSearchData())
  const lessonDigest = () => createHash('sha256').update(JSON.stringify(currentIndex())).digest('hex')
  const noteDigest = () => createHash('sha256').update(JSON.stringify(currentNotes())).digest('hex')
  const archivedDates = () => current().catalog.historyItems.filter(item => item.date !== current().catalog.latest.lesson.date)
  return {
    name: 'verified-browser-data',
    configResolved(config) { building = config.command === 'build'; base = config.base },
    buildStart() {
      data = undefined
      searchIndex = undefined
      audio = undefined
      notes = undefined
      current()
      if (building) {
        // Data uses fetch instead of native JS imports: a failed request must be
        // retryable without reloading the app or losing the current search.
        const emit = (name: string, value: unknown) => this.emitFile({ type: 'asset', name, source: JSON.stringify(value) })
        const patch = searchRelease().update
        update = patch ? emit('n1-search-update.json', patch) : undefined
        assets = {
          lessons: Object.fromEntries(current().catalog.historyItems.map(({ date }) => [date, emit(`n1-lesson-${date}.json`, current().byDate[date])])),
          searchIndex: emit('n1-search-index.json', currentIndex()),
          noteSearchIndex: emit('n1-note-search-index.json', currentNotes()),
          audioScopes: Object.fromEntries(Object.entries(currentAudio().byScope).map(([scope, value]) => [scope, emit(`n1-audio-${scope.replace('/', '-')}.json`, value)])),
        }
      }
      // Development reloads use the same complete validation as release builds.
      this.addWatchFile(join(browserDataRoot, 'src/data'))
      this.addWatchFile(join(browserDataRoot, 'n1-source'))
      this.addWatchFile(join(browserDataRoot, 'docs/automation/policy.json'))
      this.addWatchFile(join(browserDataRoot, 'public/audio/manifest.json'))
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
        // Vite may already have removed a configured development base.
        const route = pathname.startsWith(base + dataRoute.slice(1)) ? pathname.slice(base.length - 1) : pathname
        if (!route.startsWith(dataRoute)) return next()
        if (request.method !== 'GET' && request.method !== 'HEAD') { response.statusCode = 405; response.end(); return }
        try {
          const name = route.slice(dataRoute.length)
          const match = /^lesson\/(\d{4}-\d{2}-\d{2})\.json$/.exec(name)
          const audioMatch = /^audio\/((?:lesson|live|compound)\/[a-zA-Z0-9-]+|archive)\.json$/.exec(name)
          const value = name === 'search-index.json' ? currentIndex() : name === 'note-search-index.json' ? currentNotes() : match ? current().byDate[match[1]]
            : audioMatch ? currentAudio().byScope[audioMatch[1]] : undefined
          if (!value) { response.statusCode = 404; response.end('Unknown verified learning data'); return }
          response.setHeader('Content-Type', 'application/json; charset=utf-8')
          response.setHeader('Cache-Control', 'no-cache')
          response.end(request.method === 'HEAD' ? undefined : JSON.stringify(value))
        } catch (error) { next(error) }
      })
    },
    resolveId(id) { if (id.startsWith(prefix)) return `\0${id}` },
    load(id) {
      if (!id.startsWith(`\0${prefix}`)) return
      const name = id.slice(1)
      if (name === `${prefix}live-catalog`) {
        const catalog = liveUnits.map(({ id, date, title }) => ({ id, date, title }))
        const loaders = liveUnits.map(({ id }) =>
          `${JSON.stringify(id)}: () => import(${JSON.stringify(prefix + 'live-unit-' + id)}).then(m => m.default)`)
        return `export const liveUnits = ${JSON.stringify(catalog)};
          export const liveCategories = ${JSON.stringify(liveCategories)};
          export const loaders = {${loaders.join(',')}};`
      }
      if (name.startsWith(prefix + 'live-unit-')) {
        const unit = liveUnits.find(item => name === prefix + 'live-unit-' + item.id)
        if (!unit) throw Error('Unknown live unit: ' + name)
        return script(unit)
      }
      if (name === `${prefix}catalog`) return script(current().catalog)
      if (name === `${prefix}audio-client`) return script(currentAudio().availability)
      if (name === `${prefix}compound-catalog`) return script(createCompoundCatalog())
      if (name === `${prefix}data-assets`) {
        if (!building) return script({ lessons: Object.fromEntries(archivedDates().map(({ date }) => [date, `${base}${dataRoute.slice(1)}lesson/${date}.json`])),
          searchIndex: `${base}${dataRoute.slice(1)}search-index.json`, searchIndexSha256: lessonDigest(), noteSearchIndex: `${base}${dataRoute.slice(1)}note-search-index.json`, noteSearchSha256: noteDigest(),
          audioScopes: Object.fromEntries(Object.keys(currentAudio().byScope).map(scope => [scope, `${base}${dataRoute.slice(1)}audio/${scope}.json`])) })
        if (!assets) throw new Error('Verified learning data assets have not been generated')
        const fileUrl = (reference: string) => `import.meta.ROLLUP_FILE_URL_${reference}`
        const fileMap = (entries: Record<string, string>) => `{${Object.entries(entries).map(([key, reference]) => `${JSON.stringify(key)}:${fileUrl(reference)}`).join(',')}}`
        return `export default {lessons:${fileMap(assets.lessons)},searchIndex:${fileUrl(assets.searchIndex)},searchUpdate:${update ? fileUrl(update) : "undefined"},searchIndexSha256:${JSON.stringify(lessonDigest())},noteSearchIndex:${fileUrl(assets.noteSearchIndex)},noteSearchSha256:${JSON.stringify(noteDigest())},audioScopes:${fileMap(assets.audioScopes)}};`
      }
      throw new Error(`Unknown browser data module: ${name}`)
    },
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        if (!assets) throw new Error('Verified learning data assets have not been generated')
        const sizes = assertBrowserDataBudget(bundle, this.getFileName(assets.searchIndex), this.getFileName(assets.noteSearchIndex))
        console.log('N1 browser data budget: ' + JSON.stringify(sizes))
        const lessons = Object.fromEntries(Object.entries(assets.lessons).map(([date, reference]) => [date, {
          path: this.getFileName(reference), day: current().byDate[date].lesson.day, title: current().byDate[date].lesson.title,
        }]))
        const files = Object.values(bundle).filter(file => file.fileName === 'index.html' || /\.(?:js|css|json|jpe?g|png|webp|svg|avif)$/.test(file.fileName))
        const snapshot = JSON.parse(readFileSync(join(browserDataRoot, 'src/data/it-study-snapshot.json'), 'utf8'))
        const manifest = createReleaseManifest({ lessons, latestDate: current().catalog.latest.lesson.date,
          searchIndex: this.getFileName(assets.searchIndex), noteSearchIndex: this.getFileName(assets.noteSearchIndex), studySnapshotCommit: snapshot.sourceCommit,
          audioScopes: Object.fromEntries(Object.entries(assets.audioScopes).map(([scope, reference]) => [scope, this.getFileName(reference)])),
          entryPoints: files.filter(file => file.type === 'chunk' && file.isEntry).map(file => file.fileName),
          files: files.map(file => ({ path: file.fileName, content: file.type === 'chunk' ? file.code : file.source })),
        })
        this.emitFile({ type: 'asset', fileName: releaseManifestName, source: JSON.stringify(manifest, null, 2) + '\n' })
      },
    },
    handleHotUpdate(context) {
      if (!['src/data', 'public/audio', 'n1-source', 'docs/automation/policy.json'].some(path => context.file.startsWith(join(browserDataRoot, path)))) return
      data = undefined
      searchIndex = undefined
      audio = undefined
      notes = undefined
      for (const module of context.server.moduleGraph.idToModuleMap.values()) {
        if (module.id?.startsWith(`\0${prefix}`)) context.server.moduleGraph.invalidateModule(module)
      }
      context.server.ws.send({ type: 'full-reload' })
      return []
    },
  }
}
