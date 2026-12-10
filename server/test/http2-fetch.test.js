import test from 'node:test'
import assert from 'node:assert/strict'
import http2 from 'node:http2'
import { gzipSync } from 'node:zlib'
import { http2Fetch, sourceFetch } from '../src/http2-fetch.js'
import { searchFetch, withSearchContext } from '../src/search-context.js'

async function origin(t, handler) {
  const server = http2.createServer()
  const sessions = new Set()
  server.on('session', session => { sessions.add(session); session.on('close', () => sessions.delete(session)) })
  server.on('stream', (stream, headers) => { stream.on('error', () => {}); handler(stream, headers) })
  server.listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  t.after(async () => { for (const session of sessions) session.destroy(); await new Promise(resolve => server.close(resolve)) })
  return `http://127.0.0.1:${server.address().port}`
}

test('HTTP/2 reads public HTML with an honest client identity and records source coverage', async t => {
  const base = await origin(t, (stream, headers) => {
    assert.equal(headers['user-agent'], 'VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)')
    assert.equal(headers[':path'], '/search/?partition=cars&r=Mazda%20RX-7')
    stream.respond({ ':status': 200, 'content-type': 'text/html' }); stream.end('<h1>Mazda RX-7</h1>')
  })
  const state = { signal: new AbortController().signal, requests: [] }
  const response = await withSearchContext(state, () => searchFetch(base + '/search/?partition=cars&r=Mazda%20RX-7', { headers: { 'user-agent': 'VJ3DSearch/1.0 (+https://github.com/vyiito/car3d-search)' } }, http2Fetch))
  assert.equal(response.status, 200)
  assert.equal(await response.text(), '<h1>Mazda RX-7</h1>')
  assert.equal(response.url, base + '/search/?partition=cars&r=Mazda%20RX-7')
  assert.equal(state.requests[0].status, 200)
})

test('HTTP/2 decodes compressed HTML and preserves actual access denial statuses', async t => {
  const base = await origin(t, (stream, headers) => {
    if (headers[':path'] === '/denied') { stream.respond({ ':status': 403 }); stream.end('Forbidden'); return }
    stream.respond({ ':status': 200, 'content-encoding': 'gzip', 'content-type': 'text/html' }); stream.end(gzipSync('<h1>Car</h1>'))
  })
  assert.equal(await (await http2Fetch(base)).text(), '<h1>Car</h1>')
  const denied = await http2Fetch(base + '/denied')
  assert.equal(denied.ok, false)
  assert.equal(denied.status, 403)
})

test('HTTP/2 follows only same-origin redirects and supports manual redirect validation', async t => {
  const base = await origin(t, (stream, headers) => {
    const path = headers[':path']
    if (path === '/car') { stream.respond({ ':status': 200 }); stream.end('Car'); return }
    stream.respond({ ':status': 302, location: path === '/outside' ? 'http://127.0.0.1:9/private' : path === '/loop' ? '/loop' : '/car' }); stream.end()
  })
  const followed = await http2Fetch(base + '/redirect')
  assert.equal(followed.url, base + '/car')
  assert.equal(await followed.text(), 'Car')
  const manual = await http2Fetch(base + '/outside', { redirect: 'manual' })
  assert.equal(manual.status, 302)
  await assert.rejects(http2Fetch(base + '/outside'), /origin/i)
  await assert.rejects(http2Fetch(base + '/loop'), /redirect/i)
})

test('HTTP/2 cancels stalled bodies, honors deadlines and bounds decompressed responses', async t => {
  let started
  const bodyStarted = new Promise(resolve => { started = resolve })
  const base = await origin(t, (stream, headers) => {
    stream.respond({ ':status': 200, ...(headers[':path'] === '/large' ? { 'content-encoding': 'gzip' } : {}) })
    if (headers[':path'] === '/large') stream.end(gzipSync('x'.repeat(10000)))
    else { stream.write('partial'); started() }
  })
  const abort = new AbortController()
  const task = http2Fetch(base + '/stall', { signal: abort.signal })
  await bodyStarted
  abort.abort()
  await assert.rejects(task, { name: 'AbortError' })
  await assert.rejects(http2Fetch(base + '/stall', { timeoutMs: 50 }), /timeout|aborted/i)
  await assert.rejects(http2Fetch(base + '/large', { maxBytes: 1024 }), /limit|large|buffer/i)
})

test('other providers keep their existing fetch transport', async t => {
  let called = false
  t.mock.method(globalThis, 'fetch', async url => { called = true; assert.equal(String(url), 'https://example.com/model'); return new Response('Original') })
  assert.equal(await (await sourceFetch('https://example.com/model')).text(), 'Original')
  assert.equal(called, true)
})

test('a collector can reuse one HTTP/2 connection without sharing it across origins', async t => {
  const connections = new Set()
  const base = await origin(t, stream => { connections.add(stream.session); stream.respond({ ':status': 200 }); stream.end('Car') })
  const session = http2.connect(base); session.on('error', () => {})
  t.after(() => session.destroy())
  const options = { session, sessionOrigin: base }
  await Promise.all([http2Fetch(base + '/one', options), http2Fetch(base + '/two', options)])
  assert.equal(connections.size, 1)
  assert.equal(session.destroyed, false)
  await assert.rejects(http2Fetch(base, { session, sessionOrigin: 'https://example.com' }), /origin/i)
})
