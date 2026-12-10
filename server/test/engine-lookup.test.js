import test from 'node:test'
import assert from 'node:assert/strict'
import { createEngineLookup, parseVehicleEngines, parseEngineApplications } from '../src/engine-lookup.js'
import express from 'express'
import { registerEngineRoute } from '../src/engine-route.js'

const rx7 = `<h2>Second generation (FC)</h2><table class="infobox"><caption>Second generation (FC)</caption><tr><th>Production</th><td>1985–1991</td></tr><tr><th>Engine</th><td><a href="/wiki/Mazda_Wankel_engine#13B-DEI">13B-T</a></td></tr></table>
<h2>Third generation (FD)</h2><table class="infobox"><caption>Third generation (FD)</caption><tr><th>Production</th><td>1991–2002</td></tr><tr><th>Engine</th><td>1308 cc <a href="/wiki/Mazda_Wankel_engine#13B-REW">13B-REW</a> twin-turbo <a href="/wiki/Twin-turbo">twin-turbo</a></td></tr></table>`
const supra = `<h2>Fourth generation (A80; 1993)</h2><table class="infobox"><caption>Fourth generation</caption><tr><th>Production</th><td>1993–2002</td></tr><tr><th>Engine</th><td><ul><li>2997 cc <a href="/wiki/Toyota_JZ_engine#2JZ-GE">2JZ-GE</a></li><li>2997 cc <a href="/wiki/Toyota_JZ_engine#2JZ-GTE">2JZ-GTE</a> twin-turbo</li></ul></td></tr></table>`
const jz = `<div class="mw-heading mw-heading3"><h3 id="2JZ-GE">2JZ-GE</h3></div><p>Applications:</p><ul><li><a href="/wiki/Toyota_Altezza">Toyota Altezza</a> AS300</li></ul>
<div class="mw-heading mw-heading3"><h3 id="2JZ-GTE">2JZ-GTE</h3></div><p>Gearboxes:</p><ul><li><a href="/wiki/Toyota_A_transmission">Toyota A340E</a></li></ul><p>Applications:</p><ul><li><a href="/wiki/Lexus_GS">Toyota Aristo</a> 3.0V JZS147 (Japan-only)</li><li><a href="/wiki/Lexus_GS">Toyota Aristo</a> V300 JZS161 (Japan-only)</li><li><a href="/wiki/Toyota_Supra">Toyota Supra</a> RZ/Turbo JZA80</li></ul>
<div class="mw-heading mw-heading3"><h3 id="2JZ-FSE">2JZ-FSE</h3></div><p>Applications:</p><ul><li><a href="/wiki/Toyota_Progres">Toyota Progres</a></li></ul>`

test('year and generation identify a sourced engine without treating engine layout as a code', () => {
  const found = parseVehicleEngines(rx7,'Mazda RX-7','Mazda rx7 1998 Type RS')
  assert.equal(found.length,1)
  assert.equal(found[0].code,'13B-REW')
  assert.equal(found[0].from,1991)
  assert.equal(parseVehicleEngines(rx7,'Mazda RX-7','Mazda RX7 1970').length,0)
  assert.equal(parseVehicleEngines(supra,'Toyota Supra','Toyota Supra MK4').length,2)
})

test('applications use the exact engine section, exclude gearboxes and the current car, and preserve trims', () => {
  const found = parseEngineApplications(jz,{code:'2JZ-GTE',page:'Toyota JZ engine',anchor:'2JZ-GTE'},'Toyota Supra')
  assert.equal(found.length,2)
  assert.ok(found.every(x=>x.query.includes('Toyota Aristo')))
  assert.ok(found.every(x=>!x.query.includes('Altezza')&&!x.query.includes('Progres')))
  assert.notEqual(found[0].query,found[1].query)
  assert.equal(parseEngineApplications(jz,{code:'2JZ',page:'Toyota JZ engine',anchor:'2JZ-GTE'},'Toyota Supra').length,0)
})

test('generic lookup identifies a unique engine and asks for a choice when the car has alternatives', async () => {
  const calls = []
  const lookup = createEngineLookup({ requestJson: async params => {
    calls.push(params)
    if (params.action==='query') return { query:{search:[{title: params.srsearch.toLowerCase().includes('supra') ? 'Toyota Supra' : 'Mazda RX-7'}]} }
    return { parse:{title:params.page,text:params.page==='Toyota Supra'?supra:params.page==='Toyota JZ engine'?jz:params.page==='Mazda RX-7'?rx7:'<h3 id="13B-REW">13B-REW</h3><p>Applications:</p><ul><li>1991–2002 <a href="/wiki/Mazda_RX-7">Mazda RX-7</a></li></ul>'} }
  } })
  const mazda = await lookup('Mazda RX7 1998 Type RS')
  assert.equal(mazda.status,'identified')
  assert.equal(mazda.engine.code,'13B-REW')
  assert.equal(mazda.suggestions.length,0)
  assert.ok(mazda.sources.every(x=>x.url.startsWith('https://en.wikipedia.org/')))
  const choice = await lookup('Toyota Supra MK4 1998')
  assert.equal(choice.status,'choose-engine')
  assert.equal(choice.options.length,2)
  assert.equal(choice.engine,null)
  const selected = await lookup('Toyota Supra MK4 1998',choice.options.find(x=>x.code==='2JZ-GTE').id)
  assert.equal(selected.engine.code,'2JZ-GTE')
  assert.equal(selected.suggestions.length,2)
  const before = calls.length
  await lookup('Toyota Supra MK4 1998',choice.options.find(x=>x.code==='2JZ-GTE').id)
  assert.equal(calls.length,before)
  assert.equal((await lookup('BMW')).status,'needs-model')
})

test('blocked providers and unknown models stay honest, and untrusted engine links are ignored', async () => {
  const lookup = createEngineLookup({requestJson:async()=>{throw new Error('HTTP 403')}})
  await assert.rejects(lookup('Mazda RX7'),/403/)
  const unknown = createEngineLookup({requestJson:async()=>({query:{search:[]}})})
  assert.equal((await unknown('Unlisted automobile Z9')).status,'not-found')
  const html = rx7.replace('/wiki/Mazda_Wankel_engine#13B-REW','https://evil.test/wiki/Mazda_Wankel_engine#13B-REW')
  assert.equal(parseVehicleEngines(html,'Mazda RX-7','Mazda RX7 1998').length,0)
})

test('observed Wiki line breaks, valve-system links and generation articles do not corrupt engine facts', () => {
  const html=rx7.replace('1991–2002','October 1991– August 2002<br>68,589 produced').replace('13B-REW</a>','13B-REW</a> <a href="/wiki/VTEC">VTEC</a>')
  const options=parseVehicleEngines(html,'Mazda RX-7','Mazda RX7 1998 Type RS')
  assert.equal(options.length,1)
  assert.equal(options[0].code,'13B-REW')
  assert.equal(parseEngineApplications(jz.replace('/wiki/Toyota_Supra','/wiki/Toyota_Supra_(A80)'),{code:'2JZ-GTE',page:'Toyota JZ engine',anchor:'2JZ-GTE'},'Toyota Supra').length,2)
})

test('verified Wikipedia redirects support market-specific model names',async()=>{
  const lookup=createEngineLookup({requestJson:async params=>params.action==='query'?{query:{search:[{title:'Lexus GS',redirecttitle:'Toyota Aristo'}]}}:{parse:{title:'Lexus GS',text:supra}}})
  const data=await lookup('Toyota Aristo 1998')
  assert.equal(data.status,'choose-engine')
  assert.equal(data.options.length,2)
})

test('production counts and gaps between production periods cannot establish a model year',()=>{
  const gap=rx7.replace('1991–2002','1991–1993<br>1999–2002<br>1998 produced')
  assert.equal(parseVehicleEngines(gap,'Mazda RX-7','Mazda RX7 1998').length,0)
  assert.equal(parseVehicleEngines(gap,'Mazda RX-7','Mazda RX7 2000').length,1)
})

test('the engine endpoint validates choices and reports unavailable specifications without pretending no engine exists',async()=>{
  const app=express()
  registerEngineRoute(app,async query=>{if(query==='blocked model')throw new Error('HTTP 403');if(query==='timeout model')throw new Error('The operation timed out');return{status:'not-found',options:[],engine:null,sources:[],suggestions:[]}})
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve))
  const base=`http://127.0.0.1:${server.address().port}/api/engines`
  try{
    assert.equal((await fetch(base+'?q=x')).status,400)
    assert.equal((await fetch(base+'?q=BMW+M3&engine=https://evil.test')).status,400)
    assert.equal((await(await fetch(base+'?q=unknown+model')).json()).status,'not-found')
    const unavailable=await fetch(base+'?q=blocked+model')
    assert.equal(unavailable.status,503)
    const denied=await unavailable.json()
    assert.equal(denied.status,'unavailable')
    assert.equal(denied.retryable,false)
    assert.equal((await(await fetch(base+'?q=timeout+model')).json()).retryable,true)
  }finally{await new Promise(resolve=>server.close(resolve))}
})
