import { useEffect, useState } from 'react'
import { ArrowUpRight, Cog, LoaderCircle, RotateCcw } from 'lucide-react'
import { lookupEngine, type EngineLookupResult } from '../api/engines'
import { vehicleQueryPlan, isKnownGameQuery } from '../../server/src/search-core.js'

export default function EngineSuggestions({query}:{query:string}) {
  const [data,setData] = useState<EngineLookupResult|null>(null)
  const [engineId,setEngineId] = useState('')
  const [loading,setLoading] = useState(false)
  const [error,setError] = useState('')
  const [revision,setRevision] = useState(0)
  const enabled = Boolean(vehicleQueryPlan(query).anchor) && !isKnownGameQuery(query)
  useEffect(()=>{
    if(!enabled) return
    const controller = new AbortController()
    setLoading(true);setError('')
    // Cancel a replaced render before sending its request, including React's
    // development-only effect probe. Active requests retain normal aborts.
    const start=window.setTimeout(()=>{
      lookupEngine(query,engineId,controller.signal).then(result=>{if(!controller.signal.aborted)setData(result)})
        .catch(()=>{if(!controller.signal.aborted)setError('Não foi possível consultar as especificações. Tente novamente.')})
        .finally(()=>{if(!controller.signal.aborted)setLoading(false)})
    },0)
    return()=>{window.clearTimeout(start);controller.abort()}
  },[query,engineId,revision,enabled])
  if(!enabled || data?.status==='needs-model') return null
  return <section className="engineLookup" aria-label="Carros com o mesmo motor">
    <div className="engineLookupHeading"><Cog size={18}/><div><span>MOTOR DE FÁBRICA</span><h3>{!loading&&data?.engine ? data.engine.code : 'CARROS COM O MESMO MOTOR'}</h3></div></div>
    {loading&&<p className="engineLookupLoading" role="status"><LoaderCircle size={14} className="spin"/> Consultando as especificações…</p>}
    {error&&<div className="engineLookupError" role="status"><p>{error}</p><button onClick={()=>setRevision(value=>value+1)}><RotateCcw size={13}/> CONSULTAR NOVAMENTE</button></div>}
    {!loading&&!error&&data&&<>
      {data.options.length>1&&<label className="engineChoice">{data.status==='choose-engine'?'Há mais de um motor nas especificações. Escolha a versão ou o código:':'Motor selecionado'}<select aria-label="Escolher motor" value={engineId||data.engine?.id||''} disabled={loading} onChange={event=>setEngineId(event.target.value)}><option value="" disabled>Escolha um motor</option>{data.options.map(option=><option key={option.id} value={option.id}>{option.code} · {option.generation} · {option.from||'?'}–{option.to||'?'}</option>)}</select></label>}
      {data.status==='not-found'&&<p>Não foi possível confirmar o motor desse modelo e ano nas especificações consultadas.</p>}
      {data.engine&&<div className="engineIdentified"><p><strong>{data.vehicle}</strong> · {data.engine.generation}{data.engine.from?` · ${data.engine.from}–${data.engine.to}`:''}</p><p>{data.engine.label}</p><small>As aplicações abaixo compartilham o código informado pela fonte. A versão e o mercado podem alterar a configuração; mods podem ter motor trocado.</small></div>}
      {data.engine&&data.suggestions.length>0&&<><p className="engineSuggestionPrompt">Carros com o mesmo código de motor. Abra um modelo em uma nova guia.</p><div className="engineSuggestionList">{data.suggestions.map(suggestion=><a key={suggestion.query} aria-label={`Pesquisar ${suggestion.title} em nova guia`} href={`${window.location.pathname}?${new URLSearchParams({q:suggestion.query})}`} target="_blank" rel="noopener noreferrer"><span><strong>{suggestion.title}</strong></span><ArrowUpRight size={17}/></a>)}</div></>}
      {data.engine&&!data.suggestions.length&&<p className="engineEmptyApplications">Nenhum outro modelo com esse código foi confirmado na seção de aplicações consultada.</p>}
      {data.sources.length>0&&<div className="engineSources"><span>ESPECIFICAÇÕES:</span>{data.sources.map(source=><a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer">{source.title} <ArrowUpRight size={11}/></a>)}</div>}
    </>}
  </section>
}
