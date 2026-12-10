import { engineLookup } from './engine-lookup.js'

export function registerEngineRoute(app,lookup=engineLookup) {
  app.get('/api/engines',async(req,res)=>{
    const query = String(req.query.q || '').replace(/\s+/g,' ').trim().slice(0,120)
    const engineId = String(req.query.engine || '')
    if (query.length<2 || (engineId && !/^[a-f0-9]{16}$/.test(engineId))) return res.status(400).json({error:'Informe o modelo do carro e selecione um motor válido.'})
    res.set('Cache-Control','no-store')
    try { const result = await lookup(query,engineId); if(!res.destroyed) res.json(result) }
    catch (error) {
      console.warn('Vehicle engine specifications unavailable:',error instanceof Error ? error.message : String(error))
      const retryable = !/HTTP (?:400|401|403|404|429)|Selecione um motor/i.test(error instanceof Error ? error.message : String(error))
      if(!res.destroyed) res.status(503).json({status:'unavailable',retryable,error:'Não foi possível consultar as especificações do motor. Tente novamente.'})
    }
  })
}
