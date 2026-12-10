import { API_BASE, requestSignal } from './config'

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
  const boundedSignal=requestSignal(signal,45000)
  const pause=()=>new Promise<void>((resolve,reject)=>{
    const done=()=>{boundedSignal.removeEventListener('abort',abort);resolve()}
    const timer=window.setTimeout(done,700)
    const abort=()=>{window.clearTimeout(timer);reject(boundedSignal.reason)}
    boundedSignal.addEventListener('abort',abort,{once:true})
    if(boundedSignal.aborted)abort()
  })
  for(let attempt=0;attempt<2;attempt++){
    let response:Response
    try{response=await fetch(`${API_BASE}/api/engines?${params}`,{signal:boundedSignal})}
    catch(error){if(attempt===0&&!boundedSignal.aborted){await pause();continue}throw error}
    const data=await response.json().catch(()=>null)
    if(!response.ok){
      if(attempt===0&&response.status===503&&data?.retryable!==false&&!boundedSignal.aborted){await pause();continue}
      throw new Error(data?.error||'Não foi possível consultar as especificações.')
    }
    if(!data||!['needs-model','not-found','choose-engine','identified'].includes(data.status)||!Array.isArray(data.options)||!Array.isArray(data.sources)||!Array.isArray(data.suggestions))throw new Error('Resposta de especificações inválida.')
    return data
  }
  throw new Error('Não foi possível consultar as especificações.')
}
