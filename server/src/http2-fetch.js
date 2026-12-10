import http2 from 'node:http2'
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib'

// AssettoCorsaMods.io serves the identified client over HTTP/2 but denies HTTP/1.1.
// Buffer only bounded public pages, retaining TLS validation and request cancellation.
export async function http2Fetch(value, options = {}) {
  const initial = new URL(value)
  if (!['https:', 'http:'].includes(initial.protocol) || initial.username || initial.password) throw new Error('Invalid HTTP/2 URL')
  if (options.session && options.sessionOrigin !== initial.origin) throw new Error('HTTP/2 session is outside the source origin')
  const method = (options.method || 'GET').toUpperCase()
  if (!['GET', 'HEAD'].includes(method)) throw new Error('HTTP/2 source reader only supports GET and HEAD')
  const signal = options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(options.timeoutMs || 12000)]) : AbortSignal.timeout(options.timeoutMs || 12000)
  const maxBytes = options.maxBytes || 4_000_000
  const headers = Object.fromEntries(new Headers(options.headers).entries())
  for (const key of ['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'host']) delete headers[key]
  headers['accept-encoding'] ||= 'identity'

  async function read(url) {
    signal.throwIfAborted()
    return new Promise((resolve, reject) => {
      let session, stream, settled = false, received = 0, responseHeaders
      const chunks = []
      const finish = (error, response) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', abort)
        stream?.destroy()
        session?.removeListener('error', sessionError)
        if (!options.session) session?.destroy()
        if (error) reject(error); else resolve(response)
      }
      const abort = () => finish(signal.reason)
      const sessionError = error => finish(error)
      signal.addEventListener('abort', abort, { once: true })
      try {
        session = options.session || http2.connect(url.origin)
        session.on('error', sessionError)
        stream = session.request({ ...headers, ':method': method, ':path': url.pathname + url.search })
        stream.on('error', error => finish(error))
        stream.on('aborted', () => finish(new Error('HTTP/2 response aborted')))
        stream.on('close', () => { if (!settled) finish(new Error('HTTP/2 response closed before completion')) })
        stream.on('response', incoming => { responseHeaders = incoming })
        stream.on('data', chunk => {
          received += chunk.length
          if (received > maxBytes) { finish(new Error('HTTP/2 response exceeds size limit')); return }
          chunks.push(chunk)
        })
        stream.on('end', () => {
          if (settled) return
          try {
            if (!responseHeaders) throw new Error('HTTP/2 response has no headers')
            const status = Number(responseHeaders[':status'])
            const outgoing = new Headers()
            for (const [key, item] of Object.entries(responseHeaders)) if (!key.startsWith(':') && item !== undefined) outgoing.set(key, String(item))
            let body = Buffer.concat(chunks)
            const encoding = outgoing.get('content-encoding')
            if (body.length && encoding && encoding !== 'identity') {
              const decode = { gzip: gunzipSync, deflate: inflateSync, br: brotliDecompressSync }[encoding]
              if (!decode) throw new Error('Unsupported HTTP/2 content encoding')
              body = decode(body, { maxOutputLength: maxBytes })
            }
            outgoing.delete('content-encoding'); outgoing.delete('content-length')
            const response = new Response(method === 'HEAD' || [204, 205, 304].includes(status) ? null : body, { status, headers: outgoing })
            Object.defineProperty(response, 'url', { value: url.href })
            finish(null, response)
          } catch (error) { finish(error) }
        })
        stream.end()
        if (signal.aborted) abort()
      } catch (error) { finish(error) }
    })
  }

  let url = initial
  for (let redirects = 0; redirects <= 4; redirects++) {
    const response = await read(url)
    if (![301, 302, 303, 307, 308].includes(response.status) || !response.headers.has('location') || options.redirect === 'manual') return response
    if (options.redirect === 'error') throw new Error('HTTP/2 redirect not allowed')
    const next = new URL(response.headers.get('location'), url)
    if (next.origin !== initial.origin || next.username || next.password) throw new Error('HTTP/2 redirect is outside the source origin')
    url = next
  }
  throw new Error('Too many HTTP/2 redirects')
}

export function sourceFetch(value, options) {
  const url = new URL(value)
  return ['https://assettocorsamods.io', 'https://www.assettocorsamods.io'].includes(url.origin)
    ? http2Fetch(url, options) : globalThis.fetch(value, options)
}
