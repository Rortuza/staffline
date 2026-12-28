import {useState,useEffect,useRef,type PointerEvent} from 'react'
import {AlertCircle} from 'lucide-react'
import {type Appointment,staleCalendar,type State,type Shift,type Role,fmtDate,today,days,range,time,conflicts,weekOf} from './model'
import {adjust,calendarDates,minutes,clock,layout,type Mode} from './planner'

export const labels:Record<Role|'Open',string>={CD:'CD',ACD:'ACD',Lead:'Lead instructor',Instructor:'Instructor',Coverage:'Visiting',Open:'Offered'}
type Props={actorId?:string;mine?:boolean;openStudent?:(event:Appointment)=>void;mode:Mode;date:string;state:State;shifts:Shift[];manager:boolean;busy:boolean;
 select:(s:Shift)=>void;add:(date:string,start:string,end:string)=>void;day:(date:string)=>void;save:(s:Shift)=>void}

const eastern=()=>new Date().toLocaleTimeString('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'})
export function Calendar({actorId,mine,openStudent,mode,date,state,shifts,manager,busy,select,add,day,save}:Props){
 const [now,setNow]=useState(eastern)
 const [preview,setPreview]=useState<Shift>()
 const drag=useRef<{x:number;y:number;shift:Shift;edge:'start'|'end'|'move';moved:boolean;next:Shift}|null>(null)
 const scroll=useRef<HTMLDivElement>(null)
 const suppress=useRef(false)
 const dates=calendarDates(date,mode)
 const items=shifts.filter(s=>dates.includes(s.date))
 const [showStudents,setShowStudents]=useState(true)
 const [showShifts,setShowShifts]=useState(true)
 const feed=state.calendar
 const stale=feed&&staleCalendar(feed)
 const sessions=(feed?.events||[]).filter(e=>dates.includes(e.date)&&(manager?!mine||e.person===actorId:!stale&&!e.pending&&!!actorId&&e.person===actorId&&e.date>=today()))
 const displayStudents=showStudents?sessions:[]
 const displayShifts=showShifts||!sessions.length?items:[]
 const timed=[...displayShifts,...displayStudents]
 const scale=displayStudents.length?1.5:1
 const hour=60*scale
 const sessionDays=dates.map(d=>layout(displayStudents.filter(e=>e.date===d)))
 const unassigned=sessions.filter(e=>!e.person).length
 const sessionInfo=(e:Appointment)=>{
  const name=state.staff.find(p=>p.id===e.person)?.name
  const kind=!e.person?'unassigned':e.pending?'private':'assigned'
  const status=!e.person?'Instructor not assigned':(name||'Assigned')+(e.pending?' · Private':'')
  return {kind,status,title:[e.label,status,fmtDate(e.date),range(e)].join(' · ')}
 }
 const controls=sessions.length>0&&<div className="session-tools">
  <div className="segmented">{['All','Students','Shifts'].map((label,i)=>{
   const active=i===0?showStudents&&showShifts:i===1?!showShifts:!showStudents
   return <button key={label} className={active?'selected':''} aria-pressed={active} onClick={()=>{setShowStudents(i!==2);setShowShifts(i!==1)}}>{label}</button>
  })}</div>
  <span>{sessions.length} student {sessions.length===1?'appointment':'appointments'}</span>
  {manager&&showStudents&&<><span className="session-unassigned"><i/>{unassigned} · Instructor not assigned</span>
   {sessions.some(e=>e.pending)&&<span className="session-private"><i/>Private</span>}
   <span className="session-assigned"><i/>Published</span>{stale&&<strong>Sync overdue. Refresh before assigning.</strong>}</>}
 </div>
 const first=Math.min(9,...timed.map(x=>Math.floor(minutes(x.start)/60)))
 const last=Math.max(21,...timed.map(x=>Math.ceil(minutes(x.end)/60)))
 const start=timed.length?Math.min(...timed.map(s=>minutes(s.start))):900
 const anchor=dates.includes(today())&&minutes(now)>=first*60&&minutes(now)<last*60?minutes(now):start
 useEffect(()=>{const id=setInterval(()=>setNow(eastern()),30000);return()=>clearInterval(id)},[])
 useEffect(()=>{const el=scroll.current
  if(!el)return
  const earliest=displayStudents.filter(e=>e.date===date).map(e=>minutes(e.start))
  el.scrollTop=Math.max(0,((earliest.length?Math.min(...earliest):anchor)-first*60)*scale-36)
  const track=el.querySelector<HTMLElement>('[data-column="'+date+'"]')
  if(track&&el.scrollWidth>el.clientWidth)el.scrollLeft=Math.max(0,track.offsetLeft-62)
 },[date,mode,first,showStudents,showShifts,scale])
 const columns=dates.map(d=>layout(displayShifts.filter(s=>s.date===d)))
 const widths=columns.map((group,i)=>{
  const staffWidth=Math.max(0,...group.map(b=>b.count*(mode==='Day'?74:40)))
  const studentWidth=Math.max(0,...sessionDays[i].map(b=>b.count*(mode==='Day'?146:116)))
  return {min:Math.max(104,staffWidth+studentWidth),staff:studentWidth?staffWidth*100/(staffWidth+studentWidth):100}
 })
 const offered=(s:Shift)=>state.offers.some(o=>o.shift===s.id)
 function details(s:Shift){
   const person=state.staff.find(p=>p.id===s.person)
   const role:Role|'Open'=offered(s)?'Open':person?.role||'Instructor'
   const name=person?.name||'Former employee'
   const warnings=manager?conflicts(s,state.drafts,state.staff,state.requests):[]
   return {role,name,warnings,title:[name,labels[role],fmtDate(s.date),range(s),...warnings].join(' · ')}
 }
 function move(e:PointerEvent){
   const action=drag.current
   if(!action||!e.currentTarget.hasPointerCapture(e.pointerId))return
   if(!action.moved&&Math.hypot(e.clientX-action.x,e.clientY-action.y)<5)return
   action.moved=true
   const target=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-column]')?.dataset.column
   const delta=Math.round((e.clientY-action.y)/(15*scale))*15
   action.next=adjust(action.shift,delta,target||action.shift.date,action.edge)
   setPreview(action.next)
 }
 function finish(cancel=false){
   const action=drag.current
   drag.current=null
   setPreview(undefined)
   if(!action?.moved)return
   suppress.current=true
   setTimeout(()=>suppress.current=false,100)
   const {next,shift}=action
   if(!cancel&&(next.date!==shift.date||next.start!==shift.start||next.end!==shift.end))save(next)
 }
 if(mode==='Month')return <>{controls}<div className="month-scroll"><div className="month-grid">
  {days.map(d=><strong key={d}>{d}</strong>)}
  {dates.map((d,i)=><div key={d} className={'month-cell '+(date.slice(0,7)!==d.slice(0,7)?'outside':'')}>
   <button className="month-date" onClick={()=>day(d)} aria-label={'Open '+fmtDate(d)}><span className={d===today()?'current-date':''}>{Number(d.slice(8))}</span></button>
   {sessionDays[i].length>0&&<div className="month-sessions">
    {sessionDays[i].slice(0,3).map(({shift:e})=>{
     const {title,kind}=sessionInfo(e)
     return <button className={'mini-event session-'+kind} key={e.id} title={title} aria-label={title} onClick={()=>openStudent?.(e)}>{time(e.start).replace(' PM','p').replace(' AM','a')} {e.label}</button>
    })}
    <button className={'more-events '+(sessionDays[i].some(b=>!b.shift.person)?'session-unassigned':'session-assigned')} onClick={()=>day(d)}>{sessionDays[i].length} {sessionDays[i].length===1?'session':'sessions'}{sessionDays[i].some(b=>!b.shift.person)?' · '+sessionDays[i].filter(b=>!b.shift.person).length+' unassigned':''}</button>
   </div>}
   {columns[i].slice(0,3).map(({shift:s})=>{
     const {role,name,title,warnings}=details(s)
     return <button key={s.id} title={title} aria-label={title} className={'mini-event role-'+role} onClick={()=>select(s)}>{warnings.length?'! ':''}{time(s.start).replace(' AM','a').replace(' PM','p')} {name}</button>
   })}
   {columns[i].length>3&&<button className="more-events" onClick={()=>day(d)}>+{columns[i].length-3} more</button>}
  </div>)}
 </div></div></>
 const todayStr=today()
 const mins=minutes(now)
 return <>{controls}<div className="time-scroll" ref={scroll}>
 <div className="time-grid" style={{gridTemplateColumns:'62px '+widths.map(w=>'minmax('+w.min+'px,1fr)').join(' ')}}>
  <div className="time-heading zone">ET</div>
  {dates.map((d,i)=><button key={d} className="time-heading" onClick={()=>day(d)} aria-label={'Open '+fmtDate(d)}>
    {fmtDate(d,{weekday:'short'})}<span className={d===todayStr?'current-date':''}>{Number(d.slice(8))}</span>
    
  </button>)}
  <div className="time-axis" style={{height:(last-first)*hour}}>{Array.from({length:last-first},(_,i)=><span key={i} style={{top:i*hour}}>{time(clock((i+first)*60))}</span>)}</div>
  {dates.map((d,i)=><div data-column={d} key={d} style={{backgroundSize:"100% "+hour+"px",backgroundImage:scale===1?undefined:"linear-gradient(to top,var(--edge) 1px,transparent 1px,transparent 44px,var(--edge) 45px,transparent 45px)"}} className={'day-track '+(d===todayStr?'today-track':'')}>
   {manager&&(showShifts||!sessions.length)&&<button tabIndex={-1} disabled={busy} aria-label={'Add shift on '+d} className="slot-add" onClick={e=>{
    const at=Math.min(last*60-15,first*60+Math.max(0,Math.floor((e.clientY-e.currentTarget.getBoundingClientRect().top)/(15*scale)))*15)
    add(d,clock(at),clock(Math.min(1439,at+240)))
   }}/>}
   {!manager&&!state.publishedWeeks.includes(weekOf(d))&&<small className="not-live">Unpublished</small>}
   {columns[i].map(({shift:s,lane,count})=>{
    const {role,name,title,warnings}=details(s)
    const duration=minutes(s.end)-minutes(s.start)
    return <div key={s.id} className={'block-wrap role-'+role} style={{top:(minutes(s.start)-first*60)*scale,height:Math.max(6,duration*scale-2),left:lane*widths[i].staff/count+'%',width:widths[i].staff/count+'%'}}>
     <button className={'cal-event '+(duration<40?"brief ":"")+(manager?'editable ':'')+(preview?.id===s.id?'moving':'')} title={title} aria-label={title}
      onPointerDown={e=>{
       if(!manager||busy||e.pointerType==='touch'||e.button!==0)return
       e.currentTarget.setPointerCapture(e.pointerId)
       const edge=(e.target as HTMLElement).closest('[data-edge]')?.getAttribute('data-edge')
       drag.current={x:e.clientX,y:e.clientY,shift:s,edge:edge==='start'||edge==='end'?edge:'move',moved:false,next:s}
      }} onPointerMove={move} onPointerUp={()=>finish()} onPointerCancel={()=>finish(true)} onLostPointerCapture={()=>finish(true)}
      onKeyDown={e=>{if(e.key==='Escape')finish(true)}} onClick={()=>{if(!suppress.current)select(s)}}>
      <b>{warnings.length>0&&<AlertCircle size={13}/>} {name}</b>
      <span>{range(s)}</span><em>{labels[role]}</em>
      {manager&&duration>=20&&<><i data-edge="start"/><i data-edge="end"/></>}
     </button>
    </div>
   })}
   {sessionDays[i].map(({shift:e,lane,count})=>{
    const {kind,status,title}=sessionInfo(e)
    const height=(minutes(e.end)-minutes(e.start))*scale
    const width=(100-widths[i].staff)/count
    return <div key={'student-'+e.id} className={'block-wrap session-'+kind} style={{top:(minutes(e.start)-first*60)*scale,height:Math.max(5,height-2),left:widths[i].staff+lane*width+'%',width:width+'%'}}>
     <button className={'session-event'+(height<70?' short-session':'')} title={title} aria-label={title} onClick={()=>openStudent?.(e)}>
      <b>{e.label}</b><span>{status}</span>{height>=70&&<small>{range(e)}</small>}
     </button>
    </div>
   })}
   {preview?.date===d&&<div className="drag-preview" style={{top:(minutes(preview.start)-first*60)*scale,height:(minutes(preview.end)-minutes(preview.start))*scale}}>{range(preview)}</div>}
   {d===todayStr&&mins>=first*60&&mins<last*60&&<div className="now-line" style={{top:(mins-first*60)*scale}} title={now+' ET'}/>}
  </div>)}
 </div></div></>
}
