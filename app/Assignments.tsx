import {useEffect,useState} from 'react'
import {ChevronLeft,ChevronRight,RefreshCw,CalendarDays} from 'lucide-react'
import {type Snapshot,type Appointment,today,fmtDate,addDays,range,matchTeacher,covers,staleCalendar} from './model'
import {request} from './session'
import {calendarScript} from './calendar-script'

type Props={target?:{date:string;id:string};snap:Snapshot;busy:boolean;refresh:()=>Promise<void>;mutate:(action:string,payload:unknown,message:string)=>Promise<boolean>}

function Connect({snap,busy,refresh,mutate}:Props){
 const [calendarId,setCalendarId]=useState('')
 const [key,setKey]=useState('')
 const [notice,setNotice]=useState('')
 const [working,setWorking]=useState(false)
 const feed=snap.data.calendar,cd=snap.owner.role==='CD'
 const [ratio,setRatio]=useState(feed?.ratio?.toString()||'')
 useEffect(()=>{if(feed?.synced_at)setKey('')},[feed?.synced_at])
 async function pair(){
  setWorking(true);setNotice('')
  try{
   const response=await request('/api/state?center='+snap.centerId,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'calendarPair',revision:snap.revision})})
   const result=await response.json()
   if(!response.ok||!result.pairToken)throw Error(result.error||'Could not pair.')
   setKey(result.pairToken)
   await refresh()
  }catch(e){setNotice((e as Error).message)}finally{setWorking(false)}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(calendarScript(calendarId,key));setNotice('Private script copied. Paste it into a new Google Apps Script project.')}
  catch{setNotice('Allow clipboard access in your browser and try again.')}
 }
 return <details className="section-card plus-panel calendar-connect" open={!feed?.synced_at}>
  <summary>Google Calendar · {feed?.synced_at?'Connected':feed?'Waiting for first sync':'Set up'}</summary>
  <div className="connection-body">
   <p>Use the center’s appointment calendar only. One event per student, titled <strong>Avery Smith - Trevor</strong>. Staffline receives Avery S., Trevor, the date, time and an event identifier. No calendar edits, notes or guest lists.</p>
   {cd&&(!feed||key)&&<>
    <label className="field"><span>Google Calendar ID</span><input type="text" placeholder="Calendar ID from Google settings" value={calendarId} onChange={e=>setCalendarId(e.target.value)} autoComplete="off"/></label>
    <p>In <a className="plus-link" href="https://calendar.google.com/calendar/u/0/r/settings" target="_blank" rel="noreferrer">Google Calendar settings</a>, choose the appointment calendar, then Integrate calendar. Copy the Calendar ID, never the secret iCal address.</p>
    {!key?<button className="primary" disabled={working||busy||!/^[-a-zA-Z0-9._+%]+@[-a-zA-Z0-9.]+$/.test(calendarId.trim())} onClick={pair}>Prepare private connection</button>:<>
    <button className="primary" disabled={!/^[-a-zA-Z0-9._+%]+@[-a-zA-Z0-9.]+$/.test(calendarId.trim())} onClick={copy}>Copy private sync script</button>
    <ol><li>Open <a href="https://script.google.com/home/projects/create" className="plus-link" target="_blank" rel="noreferrer">a new Google Apps Script project</a> with the account that can see appointment details.</li>
    <li>Replace the starter code, save, select <b>installStaffline</b> and click Run. Review Google’s permissions.</li>
    <li>Return here and refresh. Keep the script private. It contains this center’s upload key and is available here only until you leave this page.</li></ol>
    </>}
   </>}
   {!cd&&!feed&&<p>Ask your center director to connect this center’s calendar.</p>}
   {notice&&<p role="status">{notice}</p>}
   {feed&&<>
    {!key&&!feed.synced_at&&<p>Run installStaffline in the saved project. If you lost the script, disconnect and set up a new connection.</p>}
    {feed.synced_at&&<><label className="field"><span>Students per instructor for Pulse (optional)</span><select value={ratio} onChange={e=>setRatio(e.target.value)}><option value="">Keep manual staffing targets</option>{Array.from({length:20},(_,i)=><option key={i} value={i+1}>{i+1}</option>)}</select></label>
    <p>Use peak simultaneous bookings to increase coverage targets when needed. Manual minimums still apply.</p>
    <button disabled={busy} className="secondary" onClick={()=>mutate('calendarRatio',{version:feed.version,ratio:ratio?Number(ratio):null},'Calendar planning preference saved.')}>Save staffing preference</button></>}
    {cd&&<button className="plus-link" disabled={busy} onClick={async()=>{if(window.confirm('Remove synced appointments, assignments and the upload key from this center? Google events will stay intact. Run stopStaffline in Google Apps Script to stop the timer.')){
     if(await mutate('calendarDisconnect',{version:feed.version},'Calendar disconnected.')){setKey('');setNotice('');setRatio('')}
    }}}>Disconnect and remove imported data</button>}
   </>}
  </div>
 </details>
}
export function Assignments(props:Props){
 const {snap,busy,refresh,mutate}=props
 const {actor,data}=snap,feed=data.calendar,manager=actor.role==='CD'||actor.role==='ACD'
 const [date,setDate]=useState(()=>props.target?.date||today())
 useEffect(()=>{
  if(!props.target)return
  const row=document.getElementById('session-'+props.target.id)
  row?.scrollIntoView({block:'center'})
  row?.querySelector('select')?.focus({preventScroll:true})
 },[props.target])
 const [edit,setEdit]=useState<Record<string,string>>({})
 const [review,setReview]=useState(false)
 const [version,setVersion]=useState('')
 const [,tick]=useState(0)
 useEffect(()=>{
  const timer=setInterval(()=>{tick(n=>n+1);if(!busy&&!review&&!Object.keys(edit).length&&!document.hidden)void refresh()},60000)
  return ()=>clearInterval(timer)
 },[refresh,busy,review,edit])
 const stale=feed&&staleCalendar(feed)
 const appointments=(!manager&&stale?[]:feed?.events||[]).filter(x=>x.date===date).sort((a,b)=>a.start.localeCompare(b.start)||a.label.localeCompare(b.label))
 const value=(a:Appointment)=>edit[a.id]??a.person??matchTeacher(data,a)
 const roster=data.staff.filter(p=>p.active&&!p.sample).sort((a,b)=>a.name.localeCompare(b.name))
 const list=appointments.map(e=>{
  const person=value(e),staff=roster.find(p=>p.id===person)
  return {id:e.id,person,pending:!!person&&(!staff||!covers(data,staff,e))}
 })
 const pending=list.filter(x=>x.pending).length
 const assigned=list.filter(x=>x.person).length
 const published=appointments.filter(e=>e.person&&!e.pending).length
 const changeDate=(d:string)=>{
  if(Object.keys(edit).length&&!confirm('Discard changes to this day?'))return
  setDate(d);setEdit({});setReview(false);setVersion('')
 }
 async function publish(){
  if(await mutate('calendarPublish',{version:version||feed?.version,date,list},'Assignments saved for '+fmtDate(date)+'. '+(pending?pending+' kept private until reviewed again.':''))){
   setReview(false);setEdit({});setVersion('')
  }
 }
 return <div className="plus-wrap">
  <div className="plus-line"><div><h1>{manager?'Student assignments':'My students'}</h1><p>{data.center} · Eastern time</p></div>
   <button className="secondary" disabled={busy} onClick={()=>{if(!Object.keys(edit).length||confirm('Discard changes and refresh?')){setReview(false);setVersion('');setEdit({});void refresh()}}}><RefreshCw size={16}/> Refresh</button></div>
  {manager&&<Connect {...props}/>}
  {feed?.synced_at&&<small>Last synced {new Date(feed.synced_at).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})} ET · Checks every 15 minutes</small>}
  {manager&&!!feed?.skipped&&<div className="plus-banner">{feed.skipped} timed events skipped across the four-week window. Check title format and appointment times in Google Calendar.</div>}
  {stale&&feed?.synced_at&&<div className="plus-banner">Calendar sync is over an hour old. Check with the director before using these assignments.</div>}
  <section className="section-card plus-panel">
   <div className="plus-line"><div className="plus-buttons"><button className="icon-button border" aria-label="Previous day" onClick={()=>changeDate(addDays(date,-1))}><ChevronLeft size={17}/></button><button className="icon-button border" aria-label="Next day" onClick={()=>changeDate(addDays(date,1))}><ChevronRight size={17}/></button>
   <input aria-label="Appointment date" type="date" value={date} onChange={e=>{if(/^\d{4}-\d{2}-\d{2}$/.test(e.target.value))changeDate(e.target.value)}}/><button className="plus-link" onClick={()=>changeDate(today())}>Today</button></div>
   <strong>{fmtDate(date,{weekday:'long',month:'short',day:'numeric'})}</strong></div>
   {stale&&!manager?null:!appointments.length?<p>{manager?'No synced appointments on this day. The sync covers this week and the next three.':'No published student assignments for this day.'}</p>:<>
   {manager&&<p>{published} of {appointments.length} published. Choose a staff member for each student. Assignments without a full published shift stay private until you review the day again.</p>}
   {appointments.map((e,i)=>{
    const selected=list[i]
    const scheduled=roster.filter(p=>covers(data,p,e))
    const others=roster.filter(p=>!scheduled.includes(p))
    const status=selected.pending?'Needs a published shift':edit[e.id]!==undefined?'Edited':e.pending?'Ready to publish':e.person?'Published':selected.person?'Suggested':'Unassigned'
    return <div id={'session-'+e.id} className={'assignment-row'+(props.target?.id===e.id?' selected-session':'')} key={e.id}>
     <div><strong>{e.label}</strong><p><CalendarDays size={14}/> {range(e)}</p></div>
     {manager&&<><small>Calendar · {e.teacher}<br/>{status}</small>
      <label className="assignment-picker">Instructor
       <select aria-label={'Instructor for '+e.label+' at '+e.start} value={selected.person} disabled={busy||review||!!stale||date<today()} onChange={ev=>{setVersion(v=>v||feed!.version);setEdit({...edit,[e.id]:ev.target.value})}}>
        <option value="">Unassigned</option>
        {[scheduled,others].map((people,index)=>people.length>0&&<optgroup key={index} label={index?'Needs a published shift':'Scheduled for this time'}>
         {people.map(p=><option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}
        </optgroup>)}
       </select>
       {selected.pending&&<small>Private until you publish the shift and confirm again.</small>}
       {!roster.length&&<small>Add staff to this center to assign students.</small>}
      </label></>}
    </div>
   })}
   {manager&&date>=today()&&!stale&&(review?<><div className="plus-banner">{fmtDate(date)} · {assigned-pending} to publish, {pending} to save privately, {list.length-assigned} unassigned. Private and cleared assignments will be hidden from instructors.</div>
    <div className="plus-buttons"><button className="secondary" onClick={()=>setReview(false)}>Back</button><button className="primary" disabled={busy} onClick={publish}>{assigned===pending?'Confirm and save':'Confirm and publish'}</button></div></>:<button className="primary" disabled={busy||(!assigned&&!appointments.some(e=>e.person))} onClick={()=>{setVersion(v=>v||feed!.version);setReview(true)}}>Review day</button>)}
   </>}
  </section>
 </div>
}
