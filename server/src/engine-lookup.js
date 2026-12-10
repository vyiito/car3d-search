import * as cheerio from 'cheerio'
import { createHash } from 'node:crypto'
import pLimit from 'p-limit'
import { keywordMatch, normalizeText, vehicleIdentity, vehicleQueryPlan, isKnownGameQuery } from './search-core.js'

const clean = value => String(value || '').replace(/\[[\d\s,]+\]/g,'').replace(/\s+/g,' ').trim()
const codeKey = value => String(value || '').toUpperCase().replace(/[^A-Z0-9]/g,'')
const wikiPage = title => `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g,'_'))}`
function wikiLink(href) {
  try {
    const url = new URL(href,'https://en.wikipedia.org')
    if (url.protocol !== 'https:' || url.hostname !== 'en.wikipedia.org' || url.username || url.password || !/^\/wiki\/[^:]+$/.test(url.pathname)) return null
    return { url: url.href, page: decodeURIComponent(url.pathname.slice(6)).replace(/_/g,' '), anchor: decodeURIComponent(url.hash.slice(1)) }
  } catch { return null }
}
const looksLikeCode = code => (/[0-9]/.test(code) || /^[A-Z]{3,6}$/.test(code)) && /[A-Z]/.test(code) && /^[A-Z0-9][A-Z0-9-]{1,19}$/.test(code) && !/^(?:[ILHVWRF]\d{1,2}|\d+V|DOHC|SOHC|OHV|VVT|VVTI|VTEC|IVTEC|TDI|TFSI|CRDI|GDI|EFI|MPI|PHEV|HEV)$/.test(code)

export function parseVehicleEngines(html, title, query) {
  const $ = cheerio.load(html); $('style,script,sup,.mw-editsection').remove(); $('br').replaceWith(' ')
  const plan = vehicleQueryPlan(query), groups = []
  $('table.infobox').each((_,element) => {
    const table = $(element)
    const field = name => table.find('tr').filter((_,row) => clean($(row).children('th').first().text()).toLowerCase() === name).first().children('td')
    const engines = field('engine')
    if (!engines.length) return
    const production = clean(field('production').text() || field('model years').text())
    const ranges = [...production.matchAll(/\b((?:18|19|20)\d{2})\s*(?:[–—−-]|\bto\b)\s*(?:[a-z]+\s+)?((?:18|19|20)\d{2}|present)\b/gi)]
      .map(match=>[Number(match[1]),/^present$/i.test(match[2])?new Date().getFullYear()+1:Number(match[2])])
    const firstYear = Number(production.match(/\b(?:18|19|20)\d{2}\b/)?.[0]) || null
    if (!ranges.length && firstYear) ranges.push([firstYear,firstYear])
    const from = ranges.length ? Math.min(...ranges.map(range=>range[0])) : null
    const to = ranges.length ? Math.max(...ranges.map(range=>range[1])) : null
    const generation = clean(table.find('caption,.fn').first().text())
    const heading = clean(table.prevAll('.mw-heading,h2,h3,h4').first().text())
    const context = vehicleIdentity(`${title} ${generation} ${heading}`)
    const rows = []
    engines.find('a[href]').each((_,element) => {
      const anchor = $(element), link = wikiLink(anchor.attr('href'))
      if (!link) return
      const text = clean(anchor.text())
      const codes = text.match(/\b[A-Z0-9]+(?:-[A-Z0-9]+)*\b/g) || []
      for (const code of codes.filter(looksLikeCode)) {
        const label = clean(anchor.closest('li').length ? anchor.closest('li').text() : engines.text()).slice(0,250)
        const id = createHash('sha256').update(`${title}|${code}|${generation}|${from}|${to}|${link.url}`).digest('hex').slice(0,16)
        rows.push({ id, code, label, generation, production, from, to, page: link.page, anchor: link.anchor, sourceUrl: wikiPage(title), engineSourceUrl: link.url })
      }
    })
    groups.push({context,from,to,ranges,rows})
  })
  // A specified generation and year must agree; never silently use a different one.
  const generationTerms = plan.modelTerms.map(token=>token.replace(/^(f[cd])3s$/,'$1')).filter(token=>/^[a-z]{1,4}\d[a-z0-9]*$|^f[cd]$/.test(token))
  const knownGeneration = generationTerms.filter(token=>groups.some(group=>group.context.split(' ').includes(token)))
  const selected = groups.filter(group => (!plan.year || group.ranges.some(([from,to])=>plan.year>=from&&plan.year<=to))
    && knownGeneration.every(token=>group.context.split(' ').includes(token)))
  return [...new Map(selected.flatMap(group=>group.rows).map(row=>[row.id,row])).values()].slice(0,24)
}

export function parseEngineApplications(html, engine, currentVehicle) {
  if (looksLikeCode(engine.anchor) && codeKey(engine.anchor) !== codeKey(engine.code)) return []
  const $ = cheerio.load(html); $('style,script,sup,.mw-editsection').remove()
  const heading = $('h2,h3,h4,h5').filter((_,element)=>codeKey($(element).text())===codeKey(engine.code)).first()
  if (!heading.length) return []
  const level = Number(heading[0].tagName.slice(1)), wrapper = heading.parent().hasClass('mw-heading') ? heading.parent() : heading
  let applications = false
  const found = new Map()
  for (const element of wrapper.nextAll().toArray()) {
    const node = $(element), nextHeading = node.is('h2,h3,h4,h5') ? node : node.children('h2,h3,h4,h5').first()
    if (nextHeading.length && Number(nextHeading[0].tagName.slice(1)) <= level) break
    if (nextHeading.length && looksLikeCode(clean(nextHeading.text())) && codeKey(nextHeading.text()) !== codeKey(engine.code)) break
    const text = clean(node.text())
    if (text.length < 120 && /^(?:applications?|vehicles?|cars?|used in|models?)\s*[:.]?$/i.test(text)) { applications = true; continue }
    if (nextHeading.length) applications = /applications?|vehicles?|used in/i.test(nextHeading.text())
    if (!applications || !node.is('ul,ol,table')) continue
    const items = node.is('table') ? node.find('tr').toArray() : node.children('li').toArray()
    for (const item of items) {
      const cell = $(item)
      const links = cell.find('a[href]').toArray().map(element=>({element,link:wikiLink($(element).attr('href'))})).filter(value=>value.link)
      const vehicle = links.find(value=>!/(?:engine|transmission|gearbox|turbocharger)/i.test(value.link.page) && clean($(value.element).text()).split(' ').length >= 2)
      if (!vehicle || (` ${normalizeText(vehicle.link.page)} `).startsWith(` ${normalizeText(currentVehicle)} `)) continue
      const label = clean(cell.text()).replace(/\([^)]*\)/g,'').replace(/,\s*\d.*$/,'').trim().slice(0,160)
      const search = label.replace(/^\d{4}\s*[–-]\s*(?:\d{4}|present)\s*/i,'').replace(/^\d{4}\s+/,'').trim()
      if (!search || !/[a-z]/i.test(search)) continue
      found.set(search,{ title:label, query:search, sourceUrl:engine.engineSourceUrl || `${wikiPage(engine.page)}#${encodeURIComponent(engine.code)}`, vehicleUrl:vehicle.link.url })
    }
  }
  return [...found.values()].slice(0,16)
}

async function wikiRequest(params,signal) {
  const response = await fetch('https://en.wikipedia.org/w/api.php?'+new URLSearchParams({...params,format:'json',formatversion:'2',maxlag:'5'}),{
    headers:{'user-agent':'VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)',accept:'application/json'},
    signal:AbortSignal.any([signal,AbortSignal.timeout(12000)]),
  })
  if (!response.ok) throw new Error(`Wikipedia HTTP ${response.status}`)
  const reader = response.body.getReader(), chunks = []; let size = 0
  try { while (true) { const {done,value} = await reader.read(); if(done) break; size+=value.length; if(size>3_000_000) throw new Error('Wikipedia response too large'); chunks.push(value) } }
  finally { await reader.cancel().catch(()=>{}); reader.releaseLock() }
  const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  if (payload.error) throw new Error(`Wikipedia: ${payload.error.code || 'unavailable'}`)
  return payload
}

export function createEngineLookup({requestJson=wikiRequest,now=Date.now}={}) {
  const cache = new Map(), pending = new Map(), pages = new Map(), pageFlights = new Map(), limit = pLimit(2)
  const remember = (map,key,value,max) => {map.delete(key); map.set(key,value); if(map.size>max) map.delete(map.keys().next().value)}
  async function loadPage(title,signal) {
    const cached = pages.get(title)
    if (cached && now()-cached.at<86400000) return cached.value
    if (pageFlights.has(title)) return pageFlights.get(title)
    const task = requestJson({action:'parse',page:title,prop:'text'},signal).then(payload=>{
      if (typeof payload.parse?.text !== 'string') throw new Error('Wikipedia did not supply the requested specifications')
      remember(pages,title,{at:now(),value:payload.parse},24); return payload.parse
    }).finally(()=>pageFlights.delete(title))
    pageFlights.set(title,task); return task
  }
  return async function lookup(rawQuery,engineId='') {
    const query = clean(rawQuery).slice(0,120), plan = vehicleQueryPlan(query)
    if (!plan.anchor || isKnownGameQuery(query)) return {status:'needs-model',query,engine:null,options:[],suggestions:[],sources:[]}
    const key = `${vehicleIdentity(query)}|${engineId}`
    const cached = cache.get(key)
    if (cached && now()-cached.at<(cached.value.status==='not-found'?300000:86400000)) return cached.value
    if (pending.has(key)) return pending.get(key)
    if (pending.size >= 20) throw new Error('A consulta de motores está ocupada. Tente novamente em instantes.')
    const task = limit(async()=>{
      const signal = AbortSignal.timeout(25000)
      const lookupQuery = plan.tokens.filter(token=>Number(token)!==plan.year).join(' ')
      let candidates = []
      for (const search of [...new Set([lookupQuery,[...plan.brandTerms,plan.anchor].join(' ')])]) {
        const response = await requestJson({action:'query',list:'search',srsearch:search,srlimit:'5',srnamespace:'0',srprop:'redirecttitle'},signal)
        candidates = (response.query?.search || []).map(row=>({title:row.title,score:Math.max(keywordMatch({title:row.title},lookupQuery).score,row.redirecttitle?keywordMatch({title:row.redirecttitle},lookupQuery).score:0)})).filter(row=>row.score>0).sort((a,b)=>b.score-a.score)
        if (candidates.length) break
      }
      if (!candidates.length) return {status:'not-found',query,engine:null,options:[],suggestions:[],sources:[],checkedAt:new Date(now()).toISOString()}
      const vehicle = await loadPage(candidates[0].title,signal)
      const options = parseVehicleEngines(vehicle.text,vehicle.title,query)
      const sources = [{title:vehicle.title,url:wikiPage(vehicle.title)}]
      const base = {query,vehicle:vehicle.title,options,sources,checkedAt:new Date(now()).toISOString()}
      if (!options.length) return {...base,status:'not-found',engine:null,suggestions:[]}
      const explicit = options.filter(option=>new RegExp(`(?:^|[^A-Z0-9-])${option.code.replace(/-/g,'[- ]?')}(?:$|[^A-Z0-9-])`,'i').test(query))
      const engine = engineId ? options.find(option=>option.id===engineId) : explicit.length===1 ? explicit[0] : options.length===1 ? options[0] : null
      if (engineId && !engine) throw new Error('Selecione um motor listado para este veículo.')
      if (!engine) return {...base,status:'choose-engine',engine:null,suggestions:[]}
      const specification = await loadPage(engine.page,signal)
      const suggestions = parseEngineApplications(specification.text,engine,vehicle.title)
      return {...base,status:'identified',engine,suggestions,sources:[...sources,{title:`${engine.code} · aplicações`,url:engine.engineSourceUrl}]}
    }).then(value=>{remember(cache,key,{at:now(),value},200);return value}).finally(()=>pending.delete(key))
    pending.set(key,task); return task
  }
}
export const engineLookup = createEngineLookup()
