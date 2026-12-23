import {useState,type ReactNode} from 'react'
import {Activity,ChevronLeft,ChevronRight,Download,Plus,Trash2} from 'lucide-react'
import {type State,type Shift,staleCalendar,weekOf,addDays,inWeek,range,fmtDate,time,days,uid,hours,today,conflicts} from './model'
import {type Plan,type Rule,info,stamp,coverage,forecast,generate,replacements,matchStudents,sample,subjects,validatePlan,weekHours,fit} from './plus'

type Props={data:State;cd:boolean;busy:boolean;focus:string;mutate:(action:string,payload:unknown,message:string)=>Promise<boolean>;schedule:(date:string)=>void}
const tabs=['Pulse','Forecast','What if','Build week','Reports','Setup'] as const
type Tab=typeof tabs[number]
const h=(n:number)=>Number(n.toFixed(2))+'h'
const money=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD'})
const labels={unset:'No target',short:'Short',met:'On target',extra:'Above target'}
const ordered=(a:Shift,b:Shift)=>a.date.localeCompare(b.date)||a.start.localeCompare(b.start)
function Panel({title,children}:{title:string;children:ReactNode}){
 return <section className="section-card plus-panel"><h2>{title}</h2>{children}</section>
}
function setupPlan(data:State):Plan{
 return {rules:data.plan?.rules||[],team:data.staff.filter(p=>p.active).map(p=>info(data.plan||{rules:[],team:[]},p.id))}
}
export function StafflinePlus({data,cd,busy,focus,mutate,schedule}:Props){
 const [sandbox,setSandbox]=useState<State|null>(null)
 const [date,setDate]=useState(focus)
 const [at,setAt]=useState(16*60+30)
 const [tab,setTab]=useState<Tab>('Pulse')
 const [published,setPublished]=useState(false)
 const [absent,setAbsent]=useState('')
 const [count,setCount]=useState(10),[capacity,setCapacity]=useState(3)
 const [notice,setNotice]=useState('')
 const [edit,setEdit]=useState<Plan|null>(null)
 const [confirm,setConfirm]=useState('')
 const week=weekOf(date)
 const state=sandbox||data,plan=state.plan||{team:[],rules:[]}
 const rates=cd||!!sandbox
 const shifts=(published?state.published:state.drafts).filter(s=>inWeek(s,week)).sort(ordered)
 const dates=days.map((_,i)=>addDays(week,i))
 const name=(id:string)=>state.staff.find(p=>p.id===id)?.name||'Former employee'
 const cost=(list:Shift[])=>list.reduce((sum,x)=>sum+hours(x)*(info(plan,x.person).rate??0),0)
 const priced=(list:Shift[])=>list.every(x=>info(plan,x.person).rate!=null)
 const stats=forecast(state,shifts,week)
 const gaps=stats.filter(x=>x.status==='short')
 const slots=[...new Set(stats.map(b=>b.start))].sort()
 const slot=coverage(state,shifts,date,stamp(at))
 const matching=sandbox?matchStudents(slot.people,plan,capacity,count):null
 const selected=shifts.find(s=>s.id===absent)||shifts.find(s=>s.date===date)||shifts[0]
 const remaining=shifts.filter(s=>s!==selected)
 const shortage=(list:Shift[])=>forecast(state,list,week).filter(b=>b.status==='short')
 const without=shortage(remaining)
 const suggested=tab==='Build week'?generate(state,week):[]
 const preview=[...shifts,...suggested]
 const problems=shifts.filter(x=>conflicts(x,shifts,state.staff,state.requests).length)
 function go(next:Tab){
  if(next===tab)return
  if(edit&&next!=='Setup'&&!window.confirm('Discard unsaved setup changes?'))return
  setEdit(null);setNotice('');setConfirm('');setTab(next)
  if(next==='Build week')setPublished(false)
 }
 function toggle(){
  if(edit&&!window.confirm('Discard unsaved setup changes?'))return
  setSandbox(sandbox?null:sample(week));setTab('Pulse');setPublished(false);setAbsent('');setConfirm('');setNotice('');setEdit(null)
  if(!sandbox){setAt(990);setDate(week)}
 }
 async function apply(list:Shift[],replace=false){
  if(sandbox){
   setSandbox({...sandbox,drafts:[...sandbox.drafts.filter(x=>!replace||x.id!==list[0].id),...list.map(x=>replace?x:{...x,id:uid()})]})
   setConfirm('');setNotice('Sample draft updated. Switch back to your center to exit the demo.');return
  }
  const ok=await mutate(replace?'saveShift':'generateWeek',replace?list[0]:{week},'Draft updated. Review before publishing.')
  if(ok)schedule(week)
 }
 function action(key:string,list:Shift[],label:string,replace=false){
  return confirm===key?<div className="plus-buttons"><button className="secondary compact" onClick={()=>setConfirm('')}>Cancel</button><button disabled={busy} className="primary compact" onClick={()=>apply(list,replace)}>Confirm draft change</button></div>:<button className="secondary compact" disabled={busy} onClick={()=>setConfirm(key)}>{label}</button>
 }
 const empty=<p>No staffing targets for this week. <button className="plus-link" onClick={()=>go('Setup')}>Set coverage by day and time</button></p>
 const editor=edit||setupPlan(state)
 const ruleChange=(index:number,patch:Partial<Rule>)=>setEdit({...editor,rules:editor.rules.map((r,i)=>i===index?{...r,...patch}:r)})
 const teamChange=(id:string,patch:Partial<Plan['team'][number]>)=>setEdit({...editor,team:editor.team.map(m=>m.id===id?{...m,...patch}:m)})
 async function save(){
  try{
   const next=validatePlan(editor,state,rates)
   if(sandbox)setSandbox({...sandbox,plan:next})
   else if(!await mutate('savePlan',next,'Planning settings saved.'))return
   setEdit(null);setNotice('Settings saved for '+(sandbox?'this demo':state.center)+'.')
  }catch(e){setNotice((e as Error).message)}
 }
 const rows=state.staff.map(p=>({p,m:info(plan,p.id),total:weekHours(shifts,p.id),list:shifts.filter(x=>x.person===p.id)})).filter(r=>r.p.active||r.total)
 function download(){
  const contents=[['Staff','Role','Week','Schedule','Shifts','Hours','Preferred hours','Conflict count',...(rates?['Estimated wages USD']:[])],
    ...rows.map(({p,m,total,list})=>[p.name,p.role,week,published?'Published':'Draft',list.length,total.toFixed(2),m.target??'',problems.filter(x=>x.person===p.id).length,...(rates?[m.rate==null?'':(total*m.rate).toFixed(2)]:[])])]
  const csv=contents.map(row=>row.map(cell=>'"'+String(cell).replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  a.download=(sandbox?'sample-':'')+'staffline-'+week+(published?'-published':'-draft')+'.csv'
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 return <div className="plus-wrap">
  <div className="plus-line"><div><h1>Staffline Plus</h1><p>{sandbox?'Fictional center · Changes stay in this demo':state.center+' · Free pilot'}</p></div>
   <button className="secondary" onClick={toggle}>{sandbox?'Exit demo':'Try sample center'}</button></div>
  <div className="plus-tabs">{tabs.map(t=><button key={t} aria-pressed={tab===t} onClick={()=>go(t)}>{t==='Pulse'&&<Activity size={16}/>}{t}</button>)}</div>
  {sandbox&&<div className="plus-banner">Demo only. All assignments, rates and students are fictional. Nothing is sent to staff.</div>}
  {tab!=='Setup'&&<div className="plus-line"><div className="plus-buttons">
   {[-1,1].map(direction=><button key={direction} className="icon-button border" aria-label={direction<0?'Previous week':'Next week'} disabled={!!sandbox} onClick={()=>{setDate(addDays(date,direction*7));setAbsent('');setConfirm('')}}>{direction<0?<ChevronLeft size={17}/>:<ChevronRight size={17}/>}</button>)}
   <strong>{fmtDate(week)} – {fmtDate(dates[6],{month:'short',day:'numeric',year:'numeric'})}</strong>
   {!sandbox&&<button className="plus-link" onClick={()=>{setDate(today());setAbsent('');setConfirm('')}}>Today</button>}</div>
   <div className="segmented">{['Draft','Published'].map((t,i)=><button key={t} disabled={tab==='Build week'&&i===1} className={published===!!i?'selected':''} onClick={()=>{setPublished(!!i);setConfirm('')}}>{t}</button>)}</div>
  </div>}
  {notice&&<div className="plus-banner" role="status">{notice}</div>}
  {published&&!state.publishedWeeks.includes(week)&&<p>No schedule published for this week.</p>}
  {tab==='Pulse'&&<>
   <section className="section-card plus-panel">
    <div className="pulse-days">{dates.map((d,i)=><button key={d} aria-pressed={date===d} onClick={()=>setDate(d)}>{days[i]}<b>{Number(d.slice(-2))}</b></button>)}</div>
    <div className="plus-line"><h2>{time(slot.start)} – {time(slot.end)} ET</h2><span className={'pulse-status '+slot.status}>{labels[slot.status]}</span></div>
    <input className="pulse-range" aria-label="Half-hour interval" aria-valuetext={time(slot.start)} type="range" min={0} max={1410} step={30} value={at} onChange={e=>setAt(+e.target.value)}/>
    <div className="plus-line"><small>Midnight</small><small>6 AM</small><small>Noon</small><small>6 PM</small><small>11:30 PM</small></div>
    <div className="plus-metrics"><div>Scheduled<b>{slot.people.length}</b></div><div>Target<b>{slot.rule?.need??'None'}</b></div><div>Short by<b>{slot.rule?slot.gap:'N/A'}</b></div></div>
    {!!state.calendar?.synced_at&&staleCalendar(state.calendar)&&<p>Google Calendar is out of date. Using manual targets.</p>}
    {!!state.calendar?.synced_at&&!staleCalendar(state.calendar)&&<p>Google Calendar · {slot.peak} simultaneous bookings at peak{state.calendar.ratio?' · '+state.calendar.ratio+' students per instructor':' · Manual staffing targets'}</p>}
    {slot.missing&&<p className="plus-banner">Missing {slot.missing} coverage</p>}
    <p>Staff scheduled for this entire half hour{slot.rule?.skill?' · '+slot.rule.skill+' required':''}</p>
    <div className="plus-chips">{slot.people.map(p=><span key={p.id}>{p.name} · {p.role}</span>)}{!slot.people.length&&'No one scheduled'}</div>
    {!stats.length&&empty}
   </section>
   {matching?<Panel title="Student continuity · Simulation">
    <p>Match fictional students by subject, then favor a returning instructor with space.</p>
    <div className="plus-buttons"><label>Students <input type="number" min={0} max={50} value={count} onChange={e=>setCount(Math.trunc(Math.max(0,Math.min(50,+e.target.value))))}/></label>
    <label>Capacity per instructor <input type="number" min={1} max={8} value={capacity} onChange={e=>setCapacity(Math.trunc(Math.max(1,Math.min(8,+e.target.value))))}/></label></div>
    <strong>{matching.repeats} returning matches · {matching.waiting.length} unassigned</strong>
    {matching.groups.map(g=><div className="plus-item" key={g.p.id}><b>{g.p.name} · {g.students.length}/{capacity}</b><p>{g.students.join(' / ')||'Available'}</p></div>)}
    {matching.waiting.length>0&&<p className="plus-banner">{matching.waiting.join(' / ')}</p>}
   </Panel>:<Panel title="Explore a callout"><p>See how one absence changes coverage, then compare available replacements.</p><div className="plus-buttons"><button className="secondary" onClick={()=>{setAbsent(shifts.find(s=>s.date===date&&s.start<=slot.start&&s.end>=slot.end)?.id||'');go('What if')}}>Simulate absence</button><button className="plus-link" onClick={toggle}>Try fictional student matching</button></div></Panel>}
  </>}
  {tab==='Forecast'&&<Panel title="Weekly coverage">
   <p>Based on your recurring targets and scheduled shifts. Select a half hour to see who’s working.</p>
   {!stats.length?empty:<><div className="plus-chips">{(['met','short','extra','unset'] as const).map(s=><span key={s} className={'pulse-status '+s}>{labels[s]}</span>)}</div>
   <strong>{gaps.length} of {stats.length} intervals need attention</strong>
   <div className="plus-scroll"><table><thead><tr><th>ET</th>{days.map(d=><th key={d}>{d}</th>)}</tr></thead><tbody>{slots.map(t=><tr key={t}><th>{time(t)}</th>{dates.map(d=>{
    const b=stats.find(x=>x.date===d&&x.start===t)
    return <td key={d}>{b?<button className={'pulse-status '+b.status} title={b.missing?'Missing '+b.missing:labels[b.status]} onClick={()=>{setDate(d);setAt(+t.slice(0,2)*60+Number(t.slice(3)));go('Pulse')}}>{b.people.length}/{b.rule!.need}{b.missing?' !':''}</button>:'·'}</td>
   })}</tr>)}</tbody></table></div><small>Scheduled / required. An exclamation mark means a required skill is missing.</small></>}
  </Panel>}
  {tab==='What if'&&<Panel title="Simulate an absence">
   {!selected?<p>No shifts in this week. Choose a different week or try the sample center.</p>:<>
    <label className="field"><span>Remove one shift from the simulation</span><select value={selected.id} onChange={e=>{setAbsent(e.target.value);setConfirm('')}}>{shifts.map(s=><option key={s.id} value={s.id}>{name(s.person)} · {fmtDate(s.date)} · {range(s)}</option>)}</select></label>
    <p>{h(hours(selected))} removed on {fmtDate(selected.date)}. No staff will be notified.</p>
    {stats.length?<><strong>Weekly intervals short of coverage · {gaps.length} before → {without.length} after</strong>
    <div className="plus-chips">{without.filter(b=>b.date===selected.date&&b.start<selected.end&&b.end>selected.start).map(b=><span key={b.start}>{time(b.start)} · {b.gap?b.gap+' short ':''}{b.missing}</span>)}</div></>:empty}
    <h3>Available for the full shift</h3>
    <p>Based on this center’s availability and time off. Confirm with the person before assigning. Other centers’ published hours are checked at publication.</p>
    {replacements(state,selected,remaining).length===0&&<p>No full-shift match. Check availability or adjust the shift manually.</p>}
    {replacements(state,selected,remaining).map(({p,label})=>{
     const alt={...selected,person:p.id}
     const diff=cost([alt])-cost([selected])
     return <div key={p.id} className="plus-line plus-item"><div><strong>{p.name}</strong><p>{label}</p>
      <small>{stats.length?shortage([...remaining,alt]).length+' short intervals left this week':''} {rates&&priced([selected,alt])?' '+(diff>0?'+':'')+money(diff)+' vs. original':''}</small></div>
      {!published&&action(alt.id+p.id,[alt],'Assign in draft',true)}</div>
    })}
    {published&&<p>Switch to Draft to make a change. Published shifts stay intact until you publish again.</p>}
   </>}
  </Panel>}
  {tab==='Build week'&&<Panel title="Fill staffing gaps">
   <p>Existing draft shifts stay in place. New blocks use recorded availability, time off, skills and preferred hours. Review short shifts and conflicts before publishing.</p>
   {!stats.length?empty:<>
    <strong>{suggested.length} proposed shifts · {h(suggested.reduce((n,s)=>n+hours(s),0))} added</strong>
    <p>{gaps.length} short intervals before · {shortage(preview).length} remaining {rates&&priced(suggested)&&suggested.length>0?' · '+money(cost(suggested))+' additional wages':''}</p>
    {suggested.map(s=><div className="plus-line plus-item" key={s.id}><strong>{name(s.person)}</strong><span>{fmtDate(s.date)} · {range(s)}</span></div>)}
    {suggested.length?action('generate',suggested,'Add shifts to draft'):<p>{gaps.length?'No available staff can fill these gaps. Check Availability and Setup.':'All configured targets are covered.'}</p>}
   </>}
  </Panel>}
  {tab==='Reports'&&<Panel title="Weekly staffing report">
   <div className="plus-metrics"><div>Scheduled<b>{h(shifts.reduce((n,s)=>n+hours(s),0))}</b></div><div>Flagged shifts<b>{problems.length}</b></div>{rates?<div>Est. wages<b>{priced(shifts)?money(cost(shifts)):'Rates missing'}</b></div>:<div>Shifts<b>{shifts.length}</b></div>}</div>
   <div className="plus-scroll"><table><thead><tr><th>Staff</th><th>Shifts</th><th>Hours</th><th>Preferred</th><th>Flagged</th>{rates&&<th>Est. wages</th>}</tr></thead><tbody>
   {rows.map(({p,m,total,list})=><tr key={p.id}><td>{p.name}</td><td>{list.length}</td><td>{h(total)}</td><td>{m.target==null?'Unset':h(m.target)}</td><td>{problems.filter(x=>x.person===p.id).length}</td>{rates&&<td>{m.rate==null?'Unset':money(total*m.rate)}</td>}</tr>)}
   </tbody></table></div>
   {rates&&<small>Estimates use current hourly rates and scheduled time. Overtime, breaks, taxes and actual attendance are excluded.</small>}
   {problems.map(s=><p key={s.id}>{name(s.person)} · {fmtDate(s.date)} · {range(s)} · {conflicts(s,shifts,state.staff,state.requests).join(', ')}</p>)}
   <div><button className="secondary" onClick={download}><Download size={16}/> Export weekly CSV</button></div>
  </Panel>}
  {tab==='Setup'&&<>
   <Panel title="Recurring staffing targets">
    <p>Set the minimum team size for each time block. If you choose a subject, at least one scheduled person needs that skill.</p>
    {editor.rules.map((r,i)=><div key={i} className="plus-rule">
     <label>Day<select value={r.day} onChange={e=>ruleChange(i,{day:+e.target.value})}>{days.map((d,j)=><option key={j} value={j}>{d}</option>)}</select></label>
     {(['start','end'] as const).map(k=><label key={k}>{k==='start'?'From':'To'}<select value={r[k]} onChange={e=>ruleChange(i,{[k]:e.target.value})}>{Array.from({length:48},(_,n)=><option key={n} value={stamp(n*30)}>{time(stamp(n*30))}</option>)}</select></label>)}
     <label>Staff<input type="number" min={1} max={100} value={r.need} onChange={e=>ruleChange(i,{need:+e.target.value})}/></label>
     <label>Skill<select value={r.skill} onChange={e=>ruleChange(i,{skill:e.target.value})}><option value="">Any</option>{subjects.map(x=><option key={x}>{x}</option>)}</select></label>
     <button className="icon-button" aria-label={'Remove '+days[r.day]+' target'} onClick={()=>setEdit({...editor,rules:editor.rules.filter((_,j)=>j!==i)})}><Trash2 size={16}/></button>
    </div>)}
    <div><button className="secondary compact" onClick={()=>{const last=editor.rules.at(-1);setEdit({...editor,rules:[...editor.rules,last?{...last,day:(last.day+1)%7}:{day:0,start:'15:00',end:'19:00',need:3,skill:''}]})}}><Plus size={15}/> Add block</button></div>
   </Panel>
   <Panel title="Skills and preferred hours">
    <p>Preferences guide recommendations. Directors retain control of assignments. Pickup-only staff are excluded from automatic scheduling.</p>
    {editor.team.map(m=><div className="plus-item" key={m.id}>
     <div className="plus-line"><strong>{name(m.id)}</strong><div className="plus-buttons"><label>Hours / week <input type="number" min={0} max={168} step=".5" value={m.target??''} onChange={e=>teamChange(m.id,{target:e.target.value===''?null:+e.target.value})}/></label>
     {rates&&<label>USD / hour <input type="number" min={0} step=".01" value={m.rate??''} onChange={e=>teamChange(m.id,{rate:e.target.value===''?null:+e.target.value})}/></label>}</div></div>
     <div className="plus-chips">{subjects.map(skill=><button key={skill} aria-pressed={m.skills.includes(skill)} onClick={()=>teamChange(m.id,{skills:m.skills.includes(skill)?m.skills.filter(s=>s!==skill):[...m.skills,skill]})}>{skill}</button>)}</div>
    </div>)}
    <button className="primary" disabled={busy||!edit} onClick={save}>Save planning settings</button>
    {notice&&<p>{notice}</p>}
   </Panel>
  </>}
  {sandbox&&tab==='Pulse'&&<Panel title="Shift marketplace preview">
   <p>See how staff recommendations change with availability, subject and hours.</p>
   {state.offers.map(o=>{const s=state.published.find(x=>x.id===o.shift)!
    return <div key={o.shift}><strong>{name(s.person)} offered {fmtDate(s.date)} · {range(s)}</strong>
    {state.staff.filter(p=>p.id!==s.person).map(p=>({p,...fit(state,p,s)})).sort((a,b)=>b.score-a.score).map(({p,label})=><p key={p.id}>{p.name} · {label}</p>)}</div>
   })}
  </Panel>}
 </div>
}
