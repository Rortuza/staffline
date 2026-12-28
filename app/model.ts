import type {Plan} from "./plus"
export type Role = "CD" | "ACD" | "Instructor" | "Lead" | "Coverage";
export type Slot = { start: string; end: string };
export type Person = {id:string; name:string; email:string; role:Role; color:string; active:boolean; sample?:boolean; availability: Record<string,Slot|null>; overrides:Record<string,Slot|null>};
export type Shift = {id:string; person:string; date:string; start:string; end:string; note:string};
export type RequestItem = {id:string; type:"pickup"|"swap"|"timeoff"; requester:string; shift?:string; otherShift?:string; from?:string; to?:string; start?:string; end?:string; note:string; status:"pending"|"approved"|"denied"|"cancelled"; created:string};
export type Offer = {fit?:{score:number;label:string};shift:string; by:string; created:string; pending?:boolean};
export type Notification = {id:string; person:string|"all"; text:string; at:string};
export type State = {calendar?:CalendarFeed;plan?:Plan;demo:boolean; center:string; staff:Person[]; drafts:Shift[]; published:Shift[]; publishedWeeks:string[]; offers:Offer[]; requests:RequestItem[]; notifications:Notification[]};
export type Snapshot = {preferredHours?:number|null;profile?:{full_name:string;phone:string;alerts:boolean;preferred_name?:string;calendar_view?:"Auto"|"Day"|"Week"|"Month"|"Roster"}|null;emailReady?:boolean;centerId?:number;centers?:{id:number;center:string}[];canCreate?:boolean;data:State; actor:Person; owner:Person; revision:number; preview:boolean};
export const colors = ["violet","blue","green","orange","rose","slate"];
export const days = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
export const uid = () => crypto.randomUUID();
export const today = () => new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
export function addDays(d:string,n:number){const x=new Date(d+"T12:00:00Z"); x.setUTCDate(x.getUTCDate()+n);return x.toISOString().slice(0,10);}
export function weekOf(d:string){const x=new Date(d+"T12:00:00Z");return addDays(d,-((x.getUTCDay()+6)%7));}
export function initialWeek(){const d=today(); return new Date(d+"T12:00:00Z").getUTCDay()===0?addDays(d,1):weekOf(d);}
export function inWeek(s:Shift,w:string){return s.date>=w && s.date<=addDays(w,6);}
export function hours(s:Slot){const mins=(v:string)=>Number(v.slice(0,2))*60+Number(v.slice(3));return (mins(s.end)-mins(s.start))/60;}
export function time(v:string){const h=Number(v.slice(0,2)); const m=v.slice(3);return (h%12||12)+(m==="00"?"":":"+m)+(h>=12?" PM":" AM");}
export const range = (s:Slot) => time(s.start)+" – "+time(s.end);
export const fmtDate=(d:string,opts:Intl.DateTimeFormatOptions={month:"short",day:"numeric"})=>new Date(d+"T12:00:00Z").toLocaleDateString("en-US",{...opts,timeZone:"UTC"});
export function slotFor(p:Person,date:string){if(date in p.overrides)return p.overrides[date];return p.availability[String((new Date(date+"T12:00:00Z").getUTCDay()+6)%7)];}
export function conflicts(s:Shift,all:Shift[],staff:Person[],req:RequestItem[]){const p=staff.find(x=>x.id===s.person);const available=p?slotFor(p,s.date):undefined;const result:string[]=[];if(available===null||available&&(s.start<available.start||s.end>available.end))result.push("Outside availability");if(all.some(x=>x.id!==s.id&&x.person===s.person&&x.date===s.date&&x.start<s.end&&s.start<x.end))result.push("Overlapping shift");if(req.some(r=>r.type==="timeoff"&&r.requester===s.person&&r.status==="approved"&&r.from!<=s.date&&r.to!>=s.date&&(!r.start||!r.end||(r.start<s.end&&s.start<r.end))))result.push("Approved time off");return result;}
export function emptyPerson(name:string,email:string,role:Role,color:string):Person{return{id:uid(),name,email,role,color,active:true,availability:{},overrides:{}};}
export function seed(name:string,email:string):State{
 const boss=emptyPerson(name,email,"CD","slate");boss.availability={0:{start:"14:00",end:"20:00"},1:{start:"14:00",end:"20:00"},2:{start:"14:00",end:"20:00"},3:{start:"14:00",end:"20:00"},4:{start:"14:00",end:"20:00"}};
 const people=[["Jordan Lee","ACD","violet"],["Maya Patel","Instructor","blue"],["Alex Chen","Instructor","green"],["Sam Rivera","Instructor","orange"],["Taylor Reed","Instructor","rose"],["Casey Morgan","Instructor","violet"]].map(([n,r,c])=>({...emptyPerson(n,"",r as Role,c),sample:true,availability:Object.fromEntries([0,1,2,3,4].map(i=>[String(i),{start:"14:00",end:"20:00"}]))}));
 const staff=[boss,...people],w=initialWeek();const patterns=[[0,1,2,3,4],[0,1,3,5],[0,2,4],[1,2,3],[0,3,4],[1,4,5],[2,3,5]];
 const shifts=staff.flatMap((p,i)=>patterns[i].map(d=>({id:uid(),person:p.id,date:addDays(w,d),start:d===5?"10:00":i===0?"14:30":"15:00",end:d===5?"13:00":i===0?"19:30":i%3===0?"18:30":"19:00",note:""})));
 const sampleOffer=shifts.find(x=>x.person===people[1].id)!;
 return{demo:true,center:"Acton-Concord",staff,drafts:structuredClone(shifts),published:shifts,publishedWeeks:[w],offers:[{shift:sampleOffer.id,by:sampleOffer.person,created:new Date().toISOString()}],requests:[{id:uid(),type:"timeoff",requester:people[3].id,from:addDays(w,4),to:addDays(w,4),note:"Personal appointment",status:"pending",created:new Date().toISOString()}],notifications:[{id:uid(),person:"all",text:"Sample weekly schedule published.",at:new Date().toISOString()}]};
}

export type Appointment=Slot&{id:string;date:string;label:string;teacher:string;person?:string;pending?:boolean}
export type CalendarFeed={events:Appointment[];version:string;start_date:string|null;synced_at:string|null;ratio:number|null;skipped:number}
export function covers(s:State,p:Person,event:Appointment){
 return p.active&&!p.sample&&s.published.some(x=>x.person===p.id&&x.date===event.date&&x.start<=event.start&&x.end>=event.end)
}
export function matchTeacher(s:State,event:Appointment){
 const key=event.teacher.trim().toLowerCase()
 const candidates=s.staff.filter(p=>p.active&&!p.sample&&(p.name.trim().toLowerCase()===key||p.name.trim().toLowerCase().split(/\s+/)[0]===key))
 return candidates.length===1&&covers(s,candidates[0],event)?candidates[0].id:''
}
export const staleCalendar=(calendar:CalendarFeed)=>!calendar.synced_at||Date.now()-Date.parse(calendar.synced_at)>3600000
