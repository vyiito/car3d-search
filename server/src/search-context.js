import { AsyncLocalStorage } from 'node:async_hooks'

const context = new AsyncLocalStorage()
export const withSearchSignal = (signal, task) => context.run({ signal }, task)
export const withSearchContext = (state, task) => context.run(state, task)
export const searchContext = () => context.getStore()
export const searchPageLimit = (fallback = 8) => context.getStore()?.maxPages || fallback
export function searchCheckpoint(payload) {
  const state = context.getStore()
  if (!state) return
  state.progress = { ...state.progress, ...payload }
  state.onCheckpoint?.(state.progress)
}
export async function searchFetch(url, options = {}, transport = globalThis.fetch) {
  const state = context.getStore(), signal = state?.signal
  const { optional, ...fetchOptions } = options
  const request = { url: String(url), method: options.method || 'GET', ...(optional ? { optional: true } : {}) }
  if (state?.requests) state.requests.push(request)
  try {
    const response = await transport(url, { ...fetchOptions, ...(signal ? { signal: options.signal ? AbortSignal.any([signal, options.signal]) : signal } : {}) })
    request.status = response.status
    return response
  } catch (error) { request.error = error.message; throw error }
}
