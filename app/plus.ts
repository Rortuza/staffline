import {type Shift,type State,type Person,slotFor,staleCalendar,weekOf,inWeek,hours,addDays,conflicts,seed} from './model'

export const subjects=['Elementary','Pre-algebra','Algebra','Geometry','Precalculus','Calculus','Test prep']
export type Rule={day:number;start:string;end:string;need:number;skill:string}
export type Member={id:string;skills:string[];target:number|null;rate?:number|null}
export type Plan={rules:Rule[];team:Member[]}
export const info=(plan:Plan,id:string):Member=>plan.team.find(p=>p.id===id)||{id,skills:[],target:null}
const minute=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
export const stamp=(n:number)=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const weekday=(date:string)=>(new Date(date+'T12:00Z').getUTCDay()+6)%7
export const weekHours=(list:Shift[],id:string)=>list.reduce((n,s)=>n+(s.person===id?hours(s):0),0)
export function validatePlan(plan:Plan,state:State,cd:boolean):Plan{
 const require=(ok:unknown)=>{if(!ok)throw Error('Check staffing targets, hours, skills and rates. Blocks must be on the half hour and cannot overlap.')}
 require(Array.isArray(plan.rules)&&plan.rules.length<=168&&Array.isArray(plan.team)&&plan.team.length<=state.staff.length)
 const seen=new Set<string>()
 const team=plan.team.map(({id,skills,target,rate})=>{
  require(state.staff.some(p=>p.id===id)&&!seen.has(id)&&Array.isArray(skills)&&skills.every(x=>subjects.includes(x)))
  seen.add(id)
  require(target===null||Number.isFinite(target)&&target>=0&&target<=168)
  if(cd)require(rate==null||Number.isFinite(rate)&&rate>=0&&rate<=10000)
  return {id,skills:[...new Set(skills)],target,rate:cd?rate??null:state.plan?.team.find(x=>x.id===id)?.rate??null}
 })
 for(const m of state.plan?.team||[])if(!seen.has(m.id)&&state.staff.some(p=>p.id===m.id))team.push({...m,rate:m.rate??null})
 const rules=plan.rules.map(({day,start,end,need,skill},i)=>{
  require(Number.isInteger(day)&&day>=0&&day<=6&&Number.isInteger(need)&&need>=1&&need<=100)
  require([start,end].every(x=>typeof x==='string'&&/^([01]\d|2[0-3]):(00|30)$/.test(x))&&start<end&&(!skill&&skill===''||subjects.includes(skill)))
  require(!plan.rules.slice(0,i).some(r=>r.day===day&&r.start<end&&start<r.end))
  return {day,start,end,need,skill}
 })
 return {team,rules:rules.sort((a,b)=>a.day-b.day||a.start.localeCompare(b.start))}
}
export function coverage(state:State,list:Shift[],date:string,start:string){
 const plan=state.plan||{rules:[],team:[]}
 const base=plan.rules.find(r=>r.day===weekday(date)&&r.start<=start&&r.end>start)
 const end=stamp(minute(start)+30)
 const feed=state.calendar
 const visits=feed&&!staleCalendar(feed)?feed.events.filter(e=>e.date===date&&e.start<end&&e.end>start):[]
 const peak=visits.reduce((n,x)=>Math.max(n,visits.filter(y=>y.start<=x.start&&y.end>x.start).length),0)
 const demand=feed?.ratio?Math.ceil(peak/feed.ratio):0
 const rule=demand>(base?.need??0)?{day:weekday(date),start,end,need:demand,skill:base?.skill||''}:base
 const people=state.staff.filter(p=>p.active&&list.some(s=>s.date===date&&s.person===p.id&&s.start<=start&&s.end>=end))
 const missing=rule?.skill&&!people.some(p=>info(plan,p.id).skills.includes(rule.skill))?rule.skill:''
 const gap=rule?Math.max(0,rule.need-people.length):0
 const status:'unset'|'short'|'extra'|'met'=!rule?'unset':gap||missing?'short':people.length>rule.need?'extra':'met'
 return {date,start,end,peak,rule,people,missing,gap,status}
}
export function forecast(state:State,list:Shift[],week:string){
 const times=new Set<string>()
 for(const r of state.plan?.rules||[])for(let n=minute(r.start);n<minute(r.end);n+=30)times.add(addDays(week,r.day)+' '+stamp(n))
 if(state.calendar?.ratio&&!staleCalendar(state.calendar))for(const e of state.calendar.events)if(inWeek({...e,person:'',note:''},week)){
   for(let n=Math.floor(minute(e.start)/30)*30;n<minute(e.end)&&n<1410;n+=30)times.add(e.date+' '+stamp(n))
 }
 return [...times].sort().map(t=>coverage(state,list,t.slice(0,10),t.slice(11)))
}
export function fit(state:State,p:Person,s:Shift,list=state.published){
 const mine={...s,person:p.id}
 const problems=conflicts(mine,list,state.staff,state.requests)
 const plan=state.plan||{rules:[],team:[]},m=info(plan,p.id)
 const skills=plan.rules.filter(r=>r.day===weekday(s.date)&&r.start<s.end&&r.end>s.start&&r.skill).map(r=>r.skill)
 const match=skills.length>0&&skills.every(x=>m.skills.includes(x))
 const mismatch=skills.length>0&&!match
 const available=!!slotFor(p,s.date)
 const target=m.target!=null&&weekHours(list.filter(x=>inWeek(x,weekOf(s.date))),p.id)+hours(s)<=m.target
 const score=problems.length?-1:!available||mismatch?0:1+Number(match)*2+Number(target)
 return {score,label:problems[0]||(!available?'Availability unconfirmed':mismatch?'Review subject coverage':['Fits availability',match?'Skill match':'',target?'Within preferred hours':''].filter(Boolean).join(' · '))}
}
export function replacements(state:State,s:Shift,list:Shift[]){
 return state.staff.filter(p=>p.active&&p.role!=='Coverage'&&p.id!==s.person).map(p=>({p,...fit(state,p,s,list)})).filter(x=>x.score>0||x.label==="Review subject coverage").sort((a,b)=>b.score-a.score)
}
export function generate(state:State,week:string){
 const list=state.drafts.filter(s=>inWeek(s,week))
 const added:Shift[]=[]
 for(const block of forecast(state,list,week)){
  const {date,start,end}=block
  for(let n=0;n<state.staff.length;n++){
   const {gap,missing,people}=coverage(state,list,date,start)
   if(!gap&&!missing)break
   const next={date,start,end,id:'',note:'',person:''}
   const candidates=state.staff.filter(p=>p.active&&p.role!=='Coverage'&&!people.includes(p)&&slotFor(p,date)&&
    !conflicts({...next,person:p.id},list,state.staff,state.requests).length)
   const rank=(p:Person)=>{
    const m=info(state.plan||{team:[],rules:[]},p.id),total=weekHours(list,p.id)
    return (missing&&m.skills.includes(missing)?10000:0)+(added.some(s=>s.person===p.id&&s.date===date&&s.end===start)?500:0)+(m.target??0)-total
   }
   const pick=candidates.sort((a,b)=>rank(b)-rank(a))[0]
   if(!pick||(!gap&&missing&&!info(state.plan||{team:[],rules:[]},pick.id).skills.includes(missing)))break
   const prior=added.find(s=>s.person===pick.id&&s.date===date&&s.end===start)
   if(prior)prior.end=end
   else{
    const s={...next,person:pick.id,id:'proposal-'+added.length}
    list.push(s);added.push(s)
   }
  }
 }
 return added
}
export function sample(week:string):State{
 const state=seed('Jamie Clark','')
 state.staff.forEach((p,i)=>{p.name=['Jamie','Ari','Sam','Lee','Noor','Casey','Jo'][i];p.availability=Object.fromEntries([0,1,2,3,4,5].map(d=>[d,{start:'09:00',end:'20:00'}]))})
 state.published=state.published.map(s=>({...s,date:addDays(week,weekday(s.date))}))
 state.drafts=structuredClone(state.published)
 state.requests=[];state.publishedWeeks=[week]
 state.plan={rules:[0,1,2,3,4].map(day=>({day,start:'15:00',end:'19:00',need:day===0?4:5,skill:'Algebra'})),team:state.staff.map((p,i)=>({id:p.id,skills:[i%2?'Geometry':'Algebra','Elementary'],target:20,rate:20+i}))}
 return state
}
export function matchStudents(people:Person[],plan:Plan,capacity:number,count:number){
 const groups=people.map(p=>({p,students:[] as string[]}))
 const waiting:string[]=[]
 let repeats=0
 for(let i=0;i<count;i++){
  const skill=['Algebra','Geometry','Elementary'][i%3]
  const usual=plan.team[i%plan.team.length]?.id
  const name='Student '+(i+1)+' · '+skill
  const choices=groups.filter(g=>g.students.length<capacity&&info(plan,g.p.id).skills.includes(skill))
  const chosen=choices.find(g=>g.p.id===usual)||choices.sort((a,b)=>a.students.length-b.students.length)[0]
  if(!chosen)waiting.push(name)
  else{if(chosen.p.id===usual)repeats++;chosen.students.push(name+(chosen.p.id===usual?' · Returning':''))}
 }
 return {groups,waiting,repeats}
}
