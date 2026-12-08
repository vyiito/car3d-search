import { writeFile, mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { gzipSync } from 'node:zlib'
import { setTimeout as pause } from 'node:timers/promises'
import { http2Fetch } from '../server/src/http2-fetch.js'
import { assettoCorsaModsItems } from '../server/src/assettocorsamods-adapter.js'
import { nextCatalogPages } from '../server/src/catalog-crawler.js'

const BASE = 'https://assettocorsamods.io/search/?partition=cars'
const cheerio = createRequire(new URL('../server/package.json', import.meta.url))('cheerio')
async function fetchPage(url) {
  const response = await http2Fetch(url, { headers: { 'user-agent': 'VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)', accept: 'text/html' } })
  if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`)
  return response.text()
}

export async function collectAssettoCatalog({ readPage = fetchPage, maxPages = 2000, concurrency = 2, delayMs = 500, progress = () => {} } = {}) {
  const startedAt = new Date().toISOString(), first = await readPage(BASE)
  const $ = cheerio.load(first)
  const count = Number($('#search-results-title').text().replace(/[^0-9]/g, ''))
  const firstRows = assettoCorsaModsItems(first, BASE)
  if (!count || !firstRows.length) throw new Error('Catalog structure not recognized')
  const lastPage = Math.max(1, ...nextCatalogPages(first, BASE).map(value => Number(new URL(value).searchParams.get('page') || 1)))
  if (lastPage > maxPages || count > 50000) throw new Error('Catalog exceeds the verified collection limits')
  const items = new Map(firstRows.map(item => [item.sourceUrl, item]))
  let next = 2, pagesFetched = 1, stopped = false
  const report = () => progress({ pagesFetched, totalPages: lastPage, models: items.size })
  report()
  await Promise.all(Array.from({ length: Math.min(3, concurrency) }, async () => {
    while (!stopped && next <= lastPage) {
      const page = next++
      await pause(delayMs)
      const url = new URL(BASE); url.searchParams.set('page', String(page))
      let rows
      try {
        const html = await readPage(url.href)
        rows = assettoCorsaModsItems(html, url.href)
        if (!rows.length) throw new Error(`No catalog entries on page ${page}`)
      } catch (error) { stopped = true; throw error }
      for (const row of rows) items.set(row.sourceUrl, row)
      pagesFetched++
      if (pagesFetched % 50 === 0) report()
    }
  }))
  // New uploads can shift offset pagination while a collection is running.
  for (let page = 1; page <= Math.min(5, lastPage); page++) {
    await pause(delayMs)
    const url = new URL(BASE); if (page > 1) url.searchParams.set('page', String(page))
    for (const row of assettoCorsaModsItems(await readPage(url.href), url.href)) items.set(row.sourceUrl, row)
  }
  report()
  return { schemaVersion: 1, sourceId: 'assettocorsamods-io', startedAt, generatedAt: new Date().toISOString(), pagesFetched, totalPages: lastPage,
    reportedModels: count, complete: pagesFetched === lastPage, items: [...items.values()].sort((a, b) => a.sourceUrl.localeCompare(b.sourceUrl)) }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const output = process.env.ASSETTO_INDEX_OUTPUT || '.qa/assettocorsamods.json.gz'
  const index = await collectAssettoCatalog({ progress: value => console.log(JSON.stringify(value)) })
  await mkdir(dirname(output), { recursive: true })
  await writeFile(output, gzipSync(JSON.stringify(index), { level: 9 }))
  console.log(JSON.stringify({ output, models: index.items.length, complete: index.complete }))
}
