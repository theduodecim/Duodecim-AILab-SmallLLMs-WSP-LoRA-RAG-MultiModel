import {remoteChat,remoteSettings} from '../../../apps/duodecim-studio/remote.mjs'
import {grammar,schema,specs,load,save,has,parse} from './protocol.mjs'
if(!process.argv.includes('--remote'))throw Error('Requires --remote')
const {remote:r}=await remoteSettings()
if(!r.configured)throw Error('Remote profile required')
const config={model:r.modelId,temperature:r.temperature,maxTokens:r.maxTokens,timeout:r.timeout}
if(has('remote')&&JSON.stringify(load('remote'))!==JSON.stringify(config))throw Error('Changed profile')
save('remote',config)
const examples=[
 {aim:'offbeats, contrast',rhythm:'weak accents then space',melody:'pedal then leap',harmony:'open fifth',cells:'0a2-q4'},
 {aim:'answer',rhythm:'long then short',melody:'descend by step',harmony:'third into tonic',cells:'v4_d32'}
]
function context(ref,arm){
 const {profile:p}=ref
 const compact=JSON.stringify({...p,articulations:ref.tags})
 const base=grammar+'\n'+ref.s.prompt+' '+ref.s.bpm+' BPM. '+(ref.s.high?'Upper':'Lower')+' register.'
 const rag='\nLocal abstract resources (optional, prioritize request): '+ref.context
 const style='\nStyle targets, approximate ratios. Density per 8 cells. Vary rather than copy. '+compact
 const shots='\nTwo invented half-bar examples of form and syntax. Generalize, do not repeat: '+JSON.stringify([p.offbeats>.35?examples[0]:{aim:'resonance',rhythm:'two pairs',melody:'skip then turn',harmony:'broken triad',cells:'l0l2l4l2'},p.chords>.25?{aim:'cadence',rhythm:'short short long',melody:'descending',harmony:'fifths',cells:'q4q2q0_'}:examples[1]])
 return base+(arm==='A'?'':rag)+('AB'.includes(arm)?'':style)+('ABC'.includes(arm)?'':shots)
}
const planSchema={type:'object',properties:{form:{type:'string',enum:['AABA','ABAC','ABCA']},motion:{type:'string',enum:['rise','fall','arch','pedal']},contrast:{type:'string',enum:['rhythm','register','harmony']}},required:['form','motion','contrast'],additionalProperties:false}
async function call(name,prompt,spec,s){
 if(has(name))return load(name)
 const start=Date.now()
 let trace,result,error
 try{
  trace=await remoteChat(prompt,spec)
  result=JSON.parse(trace.text)
  if(spec===schema)parse(result.bars,s)
 }catch(e){trace??=e.diagnostic;error=e.diagnostic?.code||(!trace?'connection':e.message)}
 const data={name,trace,result,error,ms:Date.now()-start,chars:prompt.length}
 save(name,data)
 console.log(name,trace?.id,data.ms,error||'ok')
 return data
}
async function task(s,arm){
 const ref=load('ref-'+s.id),name=s.id+arm
 let prompt=context(ref,arm)
 if(arm==='G'){
  const plan=await call(s.id+'P','Interpret intent and plan form, melodic motion and contrast. '+s.prompt+' '+JSON.stringify(ref.profile),planSchema,s)
  if(plan.error)return
  prompt+='\nFollow this plan: '+JSON.stringify(plan.result)
 }
 if(arm==='F'){
  if(!has(s.id+'E'))return
  const e=load(s.id+'E')
  if(!e.bars)return
  prompt+='\nRevise this generated draft once: '+JSON.stringify(e.bars)+'\nPreserve strengths. Improve: '+e.feedback.join(', ')
 }
 return call(name,prompt,schema,s)
}
const arms=process.argv.includes('--refine')?['F']:['A','B','C','D','X','G']
const queue=arms.flatMap((_,i)=>specs.map((s,j)=>[s,arms[(i+j)%arms.length]]))
async function worker(){
 while(queue.length){
  const [s,arm]=queue.shift()
  const x=await task(s,arm)
  if(x?.trace?.status===429)await new Promise(resolve=>setTimeout(resolve,30000))
 }
}
await Promise.all([worker(),worker(),worker()])

