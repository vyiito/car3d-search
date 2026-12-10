import { API_BASE, requestSignal, responseError } from './config'

export interface EngineOption {
  id: string; code: string; label: string; generation: string; production: string;
  from: number | null; to: number | null; sourceUrl: string; engineSourceUrl: string;
}
export interface EngineLookupResult {
  status: 'needs-model' | 'not-found' | 'choose-engine' | 'identified'
  query: string; vehicle?: string; engine: EngineOption | null; options: EngineOption[];
  suggestions: Array<{title:string;query:string;sourceUrl:string;vehicleUrl:string}>;
  sources: Array<{title:string;url:string}>; checkedAt?: string;
}
export async function lookupEngine(query:string,engineId:string,signal:AbortSignal):Promise<EngineLookupResult> {
  const params = new URLSearchParams({q:query})
  if(engineId) params.set('engine',engineId)
  const response = await fetch(`${API_BASE}/api/engines?${params}`,{signal:requestSignal(signal,25000)})
  if(!response.ok) throw await responseError(response)
  const data=await response.json()
  if(!['needs-model','not-found','choose-engine','identified'].includes(data.status)||!Array.isArray(data.options)||!Array.isArray(data.sources)||!Array.isArray(data.suggestions)) throw new Error('Resposta de especificações inválida.')
  return data
}
