import {useState,useEffect,useRef,type PointerEvent} from 'react'
import {AlertCircle} from 'lucide-react'
import {type State,type Shift,type Role,fmtDate,today,days,range,time,conflicts,weekOf} from './model'
import {adjust,calendarDates,minutes,clock,layout,type Mode} from './planner'

export const labels:Record<Role|'Open',string>={CD:'CD',ACD:'ACD',Lead:'Lead instructor',Instructor:'Instructor',Coverage:'Visiting',Open:'Offered'}
type Props={mode:Mode;date:string;state:State;shifts:Shift[];manager:boolean;busy:boolean;
 select:(s:Shift)=>void;add:(date:string,start:string,end:string)=>void;day:(date:string)=>void;save:(s:Shift)=>void}
const hour=60
const eastern=()=>new Date().toLocaleTimeString('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'})
export function Calendar({mode,date,state,shifts,manager,busy,select,add,day,save}:Props){
 const [now,setNow]=useState(eastern)
 const [preview,setPreview]=useState<Shift>()
 const drag=useRef<{x:number;y:number;shift:Shift;edge:'start'|'end'|'move';moved:boolean;next:Shift}|null>(null)
 const scroll=useRef<HTMLDivElement>(null)
 const suppress=useRef(false)
 const dates=calendarDates(date,mode)
 const items=shifts.filter(s=>dates.includes(s.date))
 const first=Math.min(9,...items.map(x=>Math.floor(minutes(x.start)/60)))
 const last=Math.max(21,...items.map(x=>Math.ceil(minutes(x.end)/60)))
 const start=items.length?Math.min(...items.map(s=>minutes(s.start))):900
 const anchor=dates.includes(today())&&minutes(now)>=first*60&&minutes(now)<last*60?minutes(now):start
 useEffect(()=>{const id=setInterval(()=>setNow(eastern()),30000);return()=>clearInterval(id)},[])
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=Math.max(0,anchor-first*60-65)},[dates[0],mode,first])
 const columns=dates.map(d=>layout(items.filter(s=>s.date===d)))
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
   const delta=Math.round((e.clientY-action.y)/15)*15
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
 if(mode==='Month')return <div className="month-scroll"><div className="month-grid">
  {days.map(d=><strong key={d}>{d}</strong>)}
  {dates.map((d,i)=><div key={d} className={'month-cell '+(date.slice(0,7)!==d.slice(0,7)?'outside':'')}>
   <button className="month-date" onClick={()=>day(d)} aria-label={'Open '+fmtDate(d)}><span className={d===today()?'current-date':''}>{Number(d.slice(8))}</span></button>
   {columns[i].slice(0,3).map(({shift:s})=>{
     const {role,name,title,warnings}=details(s)
     return <button key={s.id} title={title} aria-label={title} className={'mini-event role-'+role} onClick={()=>select(s)}>{warnings.length?'! ':''}{time(s.start).replace(' AM','a').replace(' PM','p')} {name}</button>
   })}
   {columns[i].length>3&&<button className="more-events" onClick={()=>day(d)}>+{columns[i].length-3} more</button>}
  </div>)}
 </div></div>
 const todayStr=today()
 const mins=minutes(now)
 return <div className="time-scroll" ref={scroll}>
 <div className="time-grid" style={{gridTemplateColumns:'62px '+columns.map(group=>'minmax('+Math.max(104,...group.map(b=>b.count*38))+'px,1fr)').join(' ')}}>
  <div className="time-heading zone">ET</div>
  {dates.map((d,i)=><button key={d} className="time-heading" onClick={()=>day(d)} aria-label={'Open '+fmtDate(d)}>
    {fmtDate(d,{weekday:'short'})}<span className={d===todayStr?'current-date':''}>{Number(d.slice(8))}</span>
    
  </button>)}
  <div className="time-axis" style={{height:(last-first)*hour}}>{Array.from({length:last-first},(_,i)=><span key={i} style={{top:i*hour}}>{time(clock((i+first)*60))}</span>)}</div>
  {dates.map((d,i)=><div data-column={d} key={d} className={'day-track '+(d===todayStr?'today-track':'')}>
   {manager&&<button tabIndex={-1} disabled={busy} aria-label={'Add shift on '+d} className="slot-add" onClick={e=>{
    const at=Math.min(last*60-15,first*60+Math.max(0,Math.floor((e.clientY-e.currentTarget.getBoundingClientRect().top)/15))*15)
    add(d,clock(at),clock(Math.min(1439,at+240)))
   }}/>}
   {!manager&&!state.publishedWeeks.includes(weekOf(d))&&<small className="not-live">Unpublished</small>}
   {columns[i].map(({shift:s,lane,count})=>{
    const {role,name,title,warnings}=details(s)
    const duration=minutes(s.end)-minutes(s.start)
    return <div key={s.id} className={'block-wrap role-'+role} style={{top:minutes(s.start)-first*60,height:Math.max(6,duration-2),left:lane*100/count+'%',width:100/count+'%'}}>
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
   {preview?.date===d&&<div className="drag-preview" style={{top:minutes(preview.start)-first*60,height:minutes(preview.end)-minutes(preview.start)}}>{range(preview)}</div>}
   {d===todayStr&&mins>=first*60&&mins<last*60&&<div className="now-line" style={{top:mins-first*60}} title={now+' ET'}/>}
  </div>)}
 </div></div>
}
