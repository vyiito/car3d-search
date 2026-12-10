import * as cheerio from 'cheerio'
import { providers } from './providers.js'
import { linkImages } from './preview-images.js'
import { crawlCatalog, sameCatalogHost, fetchCatalogPage } from './catalog-crawler.js'
import { isGameQuery, vehicleQueryVariants } from './query-plan.js'
import { searchFetch, searchContext } from './search-context.js'
import { http2Fetch } from './http2-fetch.js'
import { assettoIndex } from './assettocorsamods-index.js'

const provider = providers.find(item => item.id === 'assettocorsamods-io')
const clean = value => String(value || '').replace(/\s+/g, ' ').trim()

export function assettoCorsaModsItems(html, base = provider.baseUrl) {
  const $ = cheerio.load(html), items = new Map()
  $('a[href]').each((_, element) => {
    const anchor = $(element)
    let url
    try { url = new URL(anchor.attr('href'), base) } catch { return }
    // Only individual car listings, never categories, tracks or skins.
    if (!sameCatalogHost(url.href, provider.baseUrl) || !/^\/cars\/[^/]*\/[^/]+\/?$/i.test(url.pathname)) return
    // Some real cars have an empty category (/cars//slug/). Require a model
    // card in that case so /cars//page2/ and other navigation stay excluded.
    if (url.pathname.startsWith('/cars//') && !anchor.is('.ac-mod-card') && !anchor.find('.ac-card-title').length) return
    if (anchor.closest('header,footer,nav,aside,[class*="related"],[class*="recommend"]').length) return
    url.search = ''; url.hash = ''
    let slug
    try { slug = decodeURIComponent(url.pathname.split('/').filter(Boolean).at(-1)).replace(/[_-]+/g, ' ') } catch { return }
    const heading = clean(anchor.find('h1,h2,h3,h4,h5,.title,.mod-title,.card-title').first().text())
    const parentTitle = clean(anchor.closest('h2,h3,h4,h5').text())
    const label = clean(anchor.find('img').first().attr('alt') || anchor.attr('title'))
    const simpleText = clean(anchor.text())
    const title = heading || parentTitle || label || (simpleText && simpleText.length < 140 && !/\b(downloads?|added|power|weight)\b|\d{2}\.\d{2}\.\d{4}/i.test(simpleText) ? simpleText : slug)
    if (!title || /^(?:save|compare|download|view|details|next|previous|cars?)$/i.test(title)) return
    const imageUrl = linkImages($, anchor, base)[0] || null
    const brand = clean(anchor.find('.ac-card-category').first().text().split('·').slice(1).join(' · ')).slice(0, 120) || null
    const year = title.match(/\b(19[3-9]\d|20[0-3]\d)\b/)
    const item = {
      title, source: provider.name, sourceId: provider.id, sourceType: 'game-mods',
      sourceUrl: url.href, imageUrl, formats: [], price: null, isFree: null,
      downloadable: null, downloadUrl: null, author: null, description: null, fileSize: null,
      brand, game: 'Assetto Corsa', year: year ? Number(year[1]) : null,
      vehicleEvidence: 'catalog', isModelListing: true, score: 0,
    }
    const previous = items.get(url.href)
    if (!previous || (!previous.imageUrl && imageUrl) || (previous.title === slug && title !== slug)) {
      items.set(url.href, { ...item, imageUrl: imageUrl || previous?.imageUrl || null })
    }
  })
  return [...items.values()]
}

export async function searchAssettoCorsaMods(query, limit = 60, { transport = http2Fetch, indexSearch = assettoIndex.search } = {}) {
  if (indexSearch) {
    try { const indexed = await indexSearch(query, limit, searchContext()?.indexOffset || 0); if (indexed) return indexed } catch {}
  }
  const variants = isGameQuery(query) ? [''] : vehicleQueryVariants(query)
  return crawlCatalog({
    seeds: variants.map(value => provider.buildUrl(value)), query, limit, provider, concurrency: 1, stopOnAccessDenied: true,
    fetchPage: url => fetchCatalogPage(url, {}, (target, options) => searchFetch(target, options, transport)),
    parse: (html, base) => {
      const rows = assettoCorsaModsItems(html, base)
      if (!rows.length) {
        const $ = cheerio.load(html)
        const text = clean($('main').text() || $('body').text())
        if (!/\b(?:0 mods found|no (?:mods|results|matches) found|no results|nothing found)\b/i.test(text)) {
          throw new Error('Não foi possível identificar os resultados do catálogo.')
        }
      }
      return rows
    },
  })
}
