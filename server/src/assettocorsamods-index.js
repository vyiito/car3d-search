import { gunzipSync } from 'node:zlib'
import { prepareResults } from './search-core.js'
import { previewUrl } from './preview-url.js'

export const ASSETTO_INDEX_URL = 'https://raw.githubusercontent.com/vyiito/car3d-search/catalog-data/assettocorsamods.json'
const MAX_AGE = 7 * 24 * 60 * 60 * 1000
const carUrl = value => {
  try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && /^(?:www\.)?assettocorsamods\.io$/.test(u.hostname) && /^\/cars\/[^/]*\/[^/]+\/?$/.test(u.pathname) && !/^\/cars\/\/page\d+\/?$/i.test(u.pathname) ? u.href : null } catch { return null }
}

export function createAssettoIndex({ fetchIndex = (...args) => globalThis.fetch(...args), now = Date.now, cacheMs = 900000 } = {}) {
  let cached, pending, expiresAt = 0
  const validAge = value => Number.isFinite(Date.parse(value.generatedAt)) && now() - Date.parse(value.generatedAt) <= MAX_AGE && Date.parse(value.generatedAt) <= now() + 300000
  async function load() {
    if (cached && validAge(cached) && now() < expiresAt) return cached
    if (pending) return pending
    pending = (async () => {
      try {
        const response = await fetchIndex(ASSETTO_INDEX_URL, { signal: AbortSignal.timeout(20000), headers: { accept: 'application/octet-stream', 'user-agent': 'VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)' } })
        if (!response.ok) throw new Error(`Catalog index HTTP ${response.status}`)
        const reader = response.body.getReader(), chunks = []; let bytes = 0
        try {
          while (true) { const { done, value } = await reader.read(); if (done) break; bytes += value.length; if (bytes > 32_000_000) throw new Error('Catalog index exceeds size limit'); chunks.push(value) }
        } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
        const buffer = Buffer.concat(chunks)
        const raw = JSON.parse((buffer[0] === 31 && buffer[1] === 139 ? gunzipSync(buffer, { maxOutputLength: 32_000_000 }) : buffer).toString('utf8'))
        if (raw.schemaVersion !== 1 || raw.sourceId !== 'assettocorsamods-io' || raw.complete !== true || !validAge(raw) || !Array.isArray(raw.items) || raw.items.length > 100000 || raw.pagesFetched !== raw.totalPages || !(raw.totalPages > 0)) throw new Error('Invalid or incomplete catalog index snapshot')
        const rows = new Map()
        for (const row of raw.items) {
          const sourceUrl = carUrl(row.sourceUrl)
          if (!sourceUrl || typeof row.title !== 'string' || !row.title.trim()) continue
          rows.set(sourceUrl, { title: row.title.slice(0, 400), sourceUrl, imageUrl: previewUrl(row.imageUrl), sourceId: 'assettocorsamods-io', source: 'AssettoCorsaMods.io', sourceType: 'game-mods', game: 'Assetto Corsa', vehicleEvidence: 'catalog', isModelListing: true,
            brand: typeof row.brand === 'string' ? row.brand.trim().slice(0, 120) || null : null,
            formats: [], price: null, isFree: null, downloadable: null, downloadUrl: null, author: null, description: null, fileSize: null, year: row.year || null, score: 0 })
        }
        if (!rows.size) throw new Error('Empty catalog index')
        cached = { generatedAt: raw.generatedAt, totalPages: raw.totalPages, pagesFetched: raw.pagesFetched, complete: true, items: [...rows.values()] }
        expiresAt = now() + cacheMs
        return cached
      } catch (error) { if (cached && validAge(cached)) { expiresAt = now() + 30000; return cached } throw error }
    })().finally(() => { pending = null })
    return pending
  }
  const metadata = data => ({ generatedAt: data.generatedAt, totalModels: data.items.length, pagesFetched: data.pagesFetched, totalPages: data.totalPages, complete: data.complete })
  return {
    async warm() { return metadata(await load()) },
    async search(query, limit = 60, offset = 0) {
      const data = await load(), matches = prepareResults(data.items, query, {}, Number.MAX_SAFE_INTEGER)
      const start = Math.max(0, Math.floor(Number(offset) || 0)), size = Math.max(1, Math.min(Number(limit) || 60, 200))
      const results = matches.slice(start, start + size), nextOffset = start + results.length < matches.length ? start + results.length : null
      return { results, pagesFetched: 0, hasMore: nextOffset !== null, stopReason: nextOffset === null ? 'exhausted' : 'result-limit', sections: [ASSETTO_INDEX_URL], totalAvailable: matches.length,
        indexSnapshot: { ...metadata(data), totalMatches: matches.length, nextOffset } }
    },
    async findModel(url) {
      if (!carUrl(url)) return null
      const data = await load(), model = data.items.find(item => item.sourceUrl === url)
      return model ? { model, indexSnapshot: metadata(data) } : null
    },
  }
}
export const assettoIndex = createAssettoIndex()
