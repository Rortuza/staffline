import {createClient,type SupabaseClient} from '@supabase/supabase-js'
import {addDays,today,weekOf,covers,staleCalendar,type State,type Person,type CalendarFeed,type Appointment} from '../../../app/model'
const table='staffline_calendar'
const columns='events,assigned,version,skipped,start_date,synced_at,ratio'
type Stored=CalendarFeed&{assigned:Record<string,{person:string;email:string;pending?:boolean}>}
async function digest(token:string){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))
 return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')
}
export async function calendarFor(db:SupabaseClient,id:number):Promise<Stored|undefined>{
 const result=await db.from(table).select(columns).eq('center_id',id).maybeSingle()
 if(result.error)throw Error('Calendar connection unavailable.')
 return result.data||undefined
}
export function visibleCalendar(feed:Stored,s:State,actor:Person):CalendarFeed{
 const manager=actor.role==='CD'||actor.role==='ACD'
 const events:Appointment[]=[]
 for(const e of feed.events){
  const assigned=feed.assigned[e.id]
  const person=assigned&&s.staff.find(p=>p.id===assigned.person&&p.email===assigned.email&&p.active&&!p.sample)
  const pending=!!person&&(!!assigned.pending||!covers(s,person,e))
  if(manager)events.push({...e,person:assigned?(person?.id||''):undefined,pending})
  else if(!pending&&person?.id===actor.id&&!staleCalendar(feed)&&e.date>=today())events.push({...e,teacher:'',person:actor.id})
 }
 return {events,version:manager?feed.version:'',skipped:manager?feed.skipped:0,start_date:feed.start_date,synced_at:feed.synced_at,ratio:manager?feed.ratio:null}
}
export async function configure(db:SupabaseClient,id:number,action:string,p:any,state:State){
 if(action==='calendarPair'){
  const token=crypto.randomUUID()+crypto.randomUUID()
  const result=await db.from(table).insert({center_id:id,token_hash:await digest(token)})
  if(result.error)throw Error('Could not connect. Disconnect an existing calendar before pairing again.')
  return token
 }
 if(action==='calendarDisconnect'){
  const result=await db.from(table).delete().eq('center_id',id).eq('version',p.version).select('center_id')
  if(result.error||!result.data.length)throw Error('Calendar changed. Refresh and try again.')
  return
 }
 const feed=await calendarFor(db,id)
 if(!feed||feed.version!==p.version)throw Error('Calendar changed. Refresh and review again.')
 const update:Partial<Stored>={version:crypto.randomUUID()}
 if(action==='calendarRatio'){
  const ratio=p.ratio
  if(ratio!==null&&!(typeof ratio==='number'&&Number.isInteger(ratio)&&ratio>=1&&ratio<=20))throw Error('Use 1 to 20 students per instructor.')
  update.ratio=ratio
 }else if(action==='calendarPublish'){
  if(staleCalendar(feed)||p.date<today())throw Error('Check calendar sync and select today or a future date.')
  const day=feed.events.filter(e=>e.date===p.date)
  if(!day.length||!Array.isArray(p.list)||day.length!==p.list.length)throw Error('Review all appointments first.')
  const assigned={...feed.assigned}
  for(const e of day){
   const entry=p.list.find((v:any)=>v.id===e.id)
   if(!entry)throw Error('Review each appointment.')
   delete assigned[e.id]
   if(entry.person===''){assigned[e.id]={person:'',email:''};continue}
   const person=state.staff.find(x=>x.id===entry.person&&x.active&&!x.sample)
   if(!person)throw Error('Choose an active member of this center.')
   if(entry.pending===true){assigned[e.id]={person:person.id,email:person.email,pending:true};continue}
   if(!covers(state,person,e))throw Error('Each instructor needs a published shift covering the entire appointment.')
   assigned[e.id]={person:person.id,email:person.email}
  }
  update.assigned=assigned
 }else throw Error('Invalid calendar operation.')
 const result=await db.from(table).update(update).eq('center_id',id).eq('version',feed.version).select('center_id')
 if(result.error||!result.data.length)throw Error('Calendar changed. Refresh and review again.')
}
export function validateUpload(input:any){
 if(!input||typeof input!=='object'||Object.keys(input).some(k=>!['start','events','skipped'].includes(k)))throw Error()
 const {start,events,skipped}=input
 if(start!==weekOf(today())||!Array.isArray(events)||events.length>4000||!Number.isInteger(skipped)||skipped<0||skipped>100000)throw Error()
 const valid=new Set(Array.from({length:28},(_,i)=>addDays(start,i)))
 const ids=new Set<string>()
 const clean=events.map(e=>{
  if(!e||Object.keys(e).length!==6||!valid.has(e.date)||!/^([a-f0-9]{32})$/.test(e.id)||ids.has(e.id))throw Error()
  if(![e.start,e.end].every(t=>typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))||e.start>=e.end)throw Error()
  if(typeof e.label!=='string'||!/^[\p{L}'’-]{1,35} \p{L}\.$/u.test(e.label)||typeof e.teacher!=='string'||!/^[\p{L}'’.-]{1,35}( [\p{L}'’.-]{1,35}){0,2}$/u.test(e.teacher))throw Error()
  ids.add(e.id)
  return {id:e.id,date:e.date,start:e.start,end:e.end,label:e.label,teacher:e.teacher}
 })
 return {start_date:start,events:clean,skipped,synced_at:new Date().toISOString()}
}
export function retain(feed:Stored,events:Appointment[]){
 const old=new Map(feed.events.map(e=>[e.id,e]))
 const assigned:Stored['assigned']={}
 let changed=events.length!==feed.events.length
 for(const e of events){
  const prior=old.get(e.id)
  if(!prior||prior.date!==e.date||prior.start!==e.start||prior.end!==e.end||prior.label!==e.label||prior.teacher!==e.teacher){changed=true;continue}
  if(feed.assigned[e.id])assigned[e.id]=feed.assigned[e.id]
 }
 return {assigned,version:changed?crypto.randomUUID():feed.version}
}
export async function receive(req:Request){
 const failure=(status:number)=>Response.json({error:'Calendar upload rejected.'},{status})
 const token=req.headers.get('authorization')?.match(/^Bearer ([a-f0-9-]{72})$/)?.[1]
 if(!token)return failure(401)
 try{
  const raw=await req.text()
  if(raw.length>900000)return failure(413)
  const update=validateUpload(JSON.parse(raw))
  const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SECRET_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})
  const hash=await digest(token)
  const {data:old,error}=await db.from(table).select(columns).eq('token_hash',hash).maybeSingle()
  if(error)return failure(503)
  if(!old)return failure(403)
  const result=await db.from(table).update({...update,...retain(old,update.events)}).eq('token_hash',hash).eq('version',old.version).select('center_id')
  if(result.error)return failure(503)
  if(!result.data.length)return failure(409)
  return Response.json({ok:true,count:update.events.length,skipped:update.skipped})
 }catch{return failure(400)}
}
