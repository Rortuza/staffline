import {addDays,weekOf,type Shift} from './model'

export type Mode='Day'|'Week'|'Month'|'Roster'
export const minutes=(value:string)=>Number(value.slice(0,2))*60+Number(value.slice(3))
export const clock=(m:number)=>[Math.floor(m/60),m%60].map(n=>String(n).padStart(2,'0')).join(':')
export function navigate(date:string,mode:Mode,step:number){
 if(mode!=='Month')return addDays(date,step*(mode==='Day'?1:7))
 const first=date.slice(0,8)+'01'
 return addDays(first,step>0?32:-1).slice(0,8)+'01'
}
export function calendarDates(date:string,mode:Mode){
 if(mode==='Day')return [date]
 const start=weekOf(mode==='Month'?date.slice(0,8)+'01':date)
 const end=mode==='Month'?weekOf(addDays(navigate(date,'Month',1),-1)):start
 const dates:string[]=[]
 for(let d=start;d<=addDays(end,6);d=addDays(d,1))dates.push(d)
 return dates
}

// Only events sharing an overlap group need to split the column.
export function layout<T extends {start:string;end:string}>(shifts:T[]){
 const blocks:{shift:T;lane:number;count:number}[]=[]
 let group=0
 const ends:string[]=[]
 for(const shift of [...shifts].sort((a,b)=>a.start.localeCompare(b.start)||b.end.localeCompare(a.end))){
   if(ends.every(end=>end<=shift.start)){
     ends.length=0
     group=blocks.length
   }
   let lane=ends.findIndex(end=>end<=shift.start)
   if(lane<0)lane=ends.length
   ends[lane]=shift.end
   blocks.push({shift,lane,count:ends.length})
   if(lane===ends.length-1)for(let i=group;i<blocks.length;i++)blocks[i].count=ends.length
 }
 return blocks
}
export function adjust(shift:Shift,delta:number,date:string,edge:'start'|'end'|'move'){
 const start=minutes(shift.start),end=minutes(shift.end)
 const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
 if(edge==='end')return {...shift,end:clock(clamp(end+delta,start+Math.min(15,end-start),1439))}
 if(edge==='start')return {...shift,start:clock(clamp(start+delta,0,end-Math.min(15,end-start)))}
 const offset=clamp(delta,-start,1439-end)
 return {...shift,date,start:clock(start+offset),end:clock(end+offset)}
}
