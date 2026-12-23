import {receive,configure,calendarFor,visibleCalendar} from "./calendar"
import {fit,validatePlan,generate} from "../../../app/plus"
import {load,newCenter} from "./access";
import { range,seed,uid,colors,emptyPerson,weekOf,inWeek,addDays,conflicts,today, type State,type Person,type Shift,type RequestItem,type Slot,type Snapshot,type Role } from "../../../app/model";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const admin=(p:Person)=>p.role==="CD"||p.role==="ACD";
const check=(ok:unknown,message:string)=>{if(!ok)throw new Error(message);};
const dateOk=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T12:00:00Z"));
const timeOk=(v:unknown):v is string=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const validSlot=(s:any):s is Slot=>s&&timeOk(s.start)&&timeOk(s.end)&&s.start<s.end;
const clean=(v:unknown,max=300)=>typeof v==="string"?v.trim().slice(0,max):"";
const validRole=(v:any):v is Role=>["CD","ACD","Instructor","Lead","Coverage"].includes(v);
const ping=(s:State,person:string,text:string)=>{s.notifications.unshift({id:uid(),person,text,at:new Date().toISOString()});s.notifications=s.notifications.slice(0,250);};
function actorFor(s:State,owner:Person,as:unknown){if(as&&as!==owner.id){const p=s.staff.find(x=>x.id===as);check(admin(owner)&&s.demo&&p?.sample&&p.active,"Preview is only available for sample staff.");return p!;}return owner;}
function snapshot(data:State,owner:Person,actor:Person,revision:number):Snapshot{
 const view=structuredClone(data);
 if(view.plan&&actor.role!=="CD")view.plan.team.forEach(m=>delete m.rate)
 if(!admin(actor))delete view.plan
 for(const offer of view.offers){
   const shift=data.published.find(x=>x.id===offer.shift)
   if(shift&&actor.id!==shift.person)offer.fit=fit(data,actor,shift)
 }
 view.offers.sort((a,b)=>(b.fit?.score??-2)-(a.fit?.score??-2))
 if(!admin(actor)){view.drafts=[];view.offers=view.offers.map(o=>({...o,pending:data.requests.some(r=>r.shift===o.shift&&r.status==="pending")}));view.staff=view.staff.map(p=>p.id===actor.id?p:{...p,email:"",availability:{},overrides:{}});view.requests=view.requests.filter(r=>r.requester===actor.id||r.type==="swap"&&view.published.some(x=>x.id===r.otherShift&&x.person===actor.id));}
 view.notifications=view.notifications.filter(n=>n.person==="all"||n.person===actor.id||admin(actor)&&n.person==="management");
 if(actor.role==="Coverage"){
   view.staff=[actor]
   view.notifications=view.notifications.filter(n=>n.person===actor.id)
   view.publishedWeeks=[]
   view.requests=view.requests.filter(r=>r.requester===actor.id&&r.type==="pickup")
   view.offers=view.offers.filter(o=>data.published.some(x=>x.id===o.shift&&x.date>=today())).map(o=>({...o,by:""}))
   view.published=view.published.filter(x=>x.person===actor.id||view.offers.some(o=>o.shift===x.id)).map(x=>x.person===actor.id?x:{...x,person:"",note:""})
 }
 return{data:view,preferredHours:data.plan?.team.find(m=>m.id===actor.id)?.target??null,actor,owner,revision,preview:actor.id!==owner.id};
}
async function attachCalendar(l:Extract<Awaited<ReturnType<typeof load>>,{data:State}>,who:Person){
 if(l.owner.id!==who.id)return
 const feed=await calendarFor(l.db,l.scope.centerId)
 if(feed)l.data.calendar=visibleCalendar(feed,l.data,who)
 else delete l.data.calendar
}
export async function GET(req:Request){const l=await load(req);if("error" in l)return l.error;try{const actor=actorFor(l.data!,l.owner!,new URL(req.url).searchParams.get("as"));await attachCalendar(l,actor);return json({...snapshot(l.data!,l.owner!,actor,l.row!.revision),...l.scope});}catch(e){return json({error:(e as Error).message},400);}}
export async function POST(req:Request){
 if(!req.headers.get("content-type")?.startsWith("application/json"))return json({error:"Expected JSON."},415);
 if(new URL(req.url).searchParams.get("calendar")==="sync")return receive(req)
 const l=await load(req);if("error" in l)return l.error;const {data:s,owner,db,row}=l;
 try{
 const body=await req.json() as any,a=body.action,p=body.payload||{},who=actorFor(s,owner,body.as);const isAdmin=admin(who);
 if(["calendarPair","calendarDisconnect","calendarRatio","calendarPublish"].includes(a)){
  check(isAdmin&&who.id===owner.id,"Management permission required.")
  check(a==="calendarPublish"||a==="calendarRatio"||owner.role==="CD","Only a CD can connect or disconnect a calendar.")
  check(body.revision===row.revision,"The schedule changed. Refresh and review again.")
  const pairToken=await configure(db,l.scope.centerId,a,p,s)
  await attachCalendar(l,who)
  return json({...snapshot(s,owner,who,row.revision),...l.scope,pairToken})
 }
 await attachCalendar(l,who)
 if(a==="saveProfile"){
   check(who.id===owner.id,"Exit preview to edit your profile.")
   const full_name=clean(p.full_name,101).replace(/\s+/g," "),phone=clean(p.phone,31)
   check(full_name.length>0&&full_name.length<=100,"Enter your full name.")
   check(/^\+?[0-9 ().-]{7,30}$/.test(phone)&&/^\d{7,15}$/.test(phone.replace(/\D/g,"")),"Enter a valid phone number with 7 to 15 digits.")
   const preferred_name=clean(p.preferred_name??l.scope.profile?.preferred_name,51).replace(/\s+/g," ")
   const calendar_view=p.calendar_view??l.scope.profile?.calendar_view??"Auto"
   check(preferred_name.length<=50,"Preferred name must be 50 characters or fewer.")
   check(["Auto","Day","Week","Month","Roster"].includes(calendar_view),"Choose a valid calendar view.")
   const profile={full_name,phone,alerts:p.alerts!==false,preferred_name,calendar_view}
   const saved=await db.from("staffline_profiles").upsert({...profile,user_id:l.userId})
   if(saved.error)return json({error:"Could not save your profile. Please try again."},503)
   return json({...snapshot(s,owner,who,row.revision),...l.scope,profile})
 }
 const before=structuredClone(s.published)
 if(who.role==="Coverage"&&a!=="pickup"&&a!=="cancelRequest")return json({error:"Pickup-only access."},403)
 check(body.revision===row.revision,"The schedule changed. Refresh and try again.");
 const manager=()=>check(isAdmin,"Management permission required.");
 const staff=(id:string)=>s.staff.find(x=>x.id===id&&x.active);
 const shift=(id:string)=>s.published.find(x=>x.id===id);
 const pending=(id:string)=>s.requests.some(r=>r.status==="pending"&&(r.shift===id||r.otherShift===id));
 const cancelShift=(id:string)=>{s.offers=s.offers.filter(o=>o.shift!==id);s.requests.forEach(r=>{if(r.status==="pending"&&(r.shift===id||r.otherShift===id))r.status="cancelled";});};
 const assign=(id:string,person:string)=>{const x=shift(id);if(x)x.person=person;const d=s.drafts.find(x=>x.id===id);if(d)d.person=person;cancelShift(id);};
 if(a==="createCenter"){
   check(l.scope.canCreate&&who.id===owner.id,"Only the founding director can create centers.")
   const name=clean(p.center,100).replace(/\s+/g," ")
   check(name,"Enter a center name.")
   const lead=clean(p.directorEmail,180).toLowerCase()
   check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead)&&lead!==owner.email,"Enter the other center director’s verified email.")
   const data=newCenter(name,clean(p.directorName,80)||"Center Director",lead)
   const made=await db.from("staffline_workspace").insert({data}).select("id").single()
   if(made.error)return json({error:made.error.code==="23505"?"That center name is already in use.":"Could not create center."},400)
   return json({...snapshot(s,owner,who,row.revision),...l.scope})
 }
 else if(a==="savePlan"){
   manager()
   s.plan=validatePlan(p,s,who.role==="CD")
 }
 else if(a==="generateWeek"){
   manager()
   check(dateOk(p.week)&&weekOf(p.week)===p.week,"Select a valid week.")
   const shifts=generate(s,p.week)
   check(shifts.length>0,"No eligible shifts to add.")
   s.drafts.push(...shifts.map(x=>({...x,id:uid()})))
 }
 else if(a==="saveShift"){manager();check(staff(p.person),"Choose an active employee.");check(staff(p.person)?.role!=="Coverage"||s.published.some(y=>y.id===p.id&&y.person===p.person),"Pickup-only staff must request an offered shift.");check(dateOk(p.date)&&validSlot(p),"Enter a date and a valid same-day shift.");const x:Shift={id:p.id||uid(),person:p.person,date:p.date,start:p.start,end:p.end,note:clean(p.note,200)};const i=s.drafts.findIndex(y=>y.id===x.id);if(i>=0)s.drafts[i]=x;else {s.drafts.push(x);const repeat=Number(p.repeat||1);check(Number.isInteger(repeat)&&repeat>=1&&repeat<=12,"Choose between 1 and 12 weeks.");for(let k=1;k<repeat;k++)s.drafts.push({...x,id:uid(),date:addDays(x.date,k*7)});}}
 else if(a==="deleteShift"){manager();s.drafts=s.drafts.filter(x=>x.id!==p.id);}
 else if(a==="copyWeek"){manager();check(dateOk(p.week),"Choose a valid week.");const w=weekOf(p.week);check(!s.drafts.some(x=>inWeek(x,w)),"This week already contains shifts. Clear those drafts before copying.");const previous=addDays(w,-7);s.drafts.push(...s.drafts.filter(x=>inWeek(x,previous)&&staff(x.person)&&staff(x.person)?.role!=="Coverage").map(x=>({...x,id:uid(),date:addDays(x.date,7)})));}
 else if(a==="publish"){manager();check(dateOk(p.week),"Invalid week.");const w=weekOf(p.week),next=s.drafts.filter(x=>inWeek(x,w)&&staff(x.person));for(const old of s.published.filter(x=>inWeek(x,w))){const n=next.find(x=>x.id===old.id);if(!n||JSON.stringify(n)!==JSON.stringify(old))cancelShift(old.id);}
 s.published=[...s.published.filter(x=>!inWeek(x,w)),...structuredClone(next)];if(!s.publishedWeeks.includes(w))s.publishedWeeks.push(w);ping(s,"all","Schedule for "+w+" has been published.");}
 else if(a==="savePerson"){manager();check(clean(p.name)&&validRole(p.role),"Name and role are required.");const email=clean(p.email,180).toLowerCase();check(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"Enter a valid email.");check(!email||!s.staff.some(x=>x.email===email&&x.id!==p.id),"This email is already registered.");
 const existing=s.staff.find(x=>x.id===p.id);
 check(who.role==="CD"||p.role!=="CD"&&existing?.role!=="CD","Only a CD can manage director access.")
 if(existing){check(existing.id!==owner.id||p.role===owner.role&&email===owner.email,"You cannot modify your own access role or email.");check(existing.id!==s.staff[0].id||p.role==="CD"&&email===existing.email,"The founding CD account cannot be reassigned.");Object.assign(existing,{name:clean(p.name,80),role:p.role,email,active:true,sample:existing.sample&&!email});}else{check(email||s.demo,"An email is required for live employees.");s.staff.push({...emptyPerson(clean(p.name,80),email,p.role,colors[s.staff.length%colors.length]),sample:!email});}}
 else if(a==="deactivate"){manager();check(p.id!==owner.id&&p.id!==s.staff[0].id,"You cannot deactivate yourself or the founding director.");const x=staff(p.id);check(x,"Employee not found.");check(who.role==="CD"||x?.role!=="CD","Only a CD can deactivate another CD.");check(!s.drafts.some(y=>y.person===x!.id&&y.date>=today())&&!s.published.some(y=>y.person===x!.id&&y.date>=today()),"Remove and publish this employee's future shifts before deactivating.");x!.active=false;s.requests.forEach(r=>{if(r.requester===p.id&&r.status==="pending")r.status="cancelled"});}
 else if(a==="availability"){const target=staff(p.id||who.id);check(target&&(isAdmin||target.id===who.id),"Employee not found.");check(p.availability&&p.overrides,"Invalid availability.");for(const [k,v] of Object.entries(p.availability)){check(/^[0-6]$/.test(k)&&(v===null||validSlot(v)),"Invalid weekly availability.");}for(const [k,v] of Object.entries(p.overrides)){check(dateOk(k)&&(v===null||validSlot(v)),"Invalid date override.");}if(p.preferredHours!==undefined){
  check(p.preferredHours===null||Number.isFinite(p.preferredHours)&&p.preferredHours>=0&&p.preferredHours<=168,"Enter 0 to 168 preferred weekly hours.")
  s.plan??={rules:[],team:[]}
  const member=s.plan.team.find(x=>x.id===target!.id)
  if(member)member.target=p.preferredHours
  else s.plan.team.push({id:target!.id,skills:[],target:p.preferredHours})
 }
 target!.availability=p.availability;target!.overrides=p.overrides;ping(s,"management",target!.name+" updated availability.");}
 else if(a==="offer"){const x=shift(p.shift);check(x&&x.person===who.id&&x.date>=today(),"You can only offer your own upcoming published shift.");check(!s.offers.some(o=>o.shift===x!.id)&&!pending(x!.id),"This shift already has a coverage request.");s.offers.push({shift:x!.id,by:who.id,created:new Date().toISOString()});ping(s,"all",who.name+" offered a shift on "+x!.date+".");}
 else if(a==="withdraw"){const o=s.offers.find(o=>o.shift===p.shift);check(o&&(o.by===who.id||isAdmin),"Offer not found.");cancelShift(p.shift);}
 else if(a==="pickup"){const x=shift(p.shift);check(x&&x.date>=today()&&s.offers.some(o=>o.shift===x!.id)&&x.person!==who.id,"This shift is not available.");check(!pending(x!.id),"A request is already pending.");check(!conflicts({...x!,person:who.id},s.published,s.staff,s.requests).includes("Overlapping shift"),"This shift overlaps your schedule.");s.requests.unshift({id:uid(),type:"pickup",requester:who.id,shift:x!.id,note:"",status:"pending",created:new Date().toISOString()});ping(s,"management",who.name+" requested shift coverage.");}
 else if(a==="swap"){const x=shift(p.shift),y=shift(p.otherShift);check(x&&y&&x.person===who.id&&staff(y.person)?.role!=="Coverage"&&y.person!==who.id&&x.date>=today()&&y.date>=today(),"Select your shift and a coworker's upcoming shift.");check(!pending(x!.id)&&!pending(y!.id)&&!s.offers.some(o=>o.shift===x!.id||o.shift===y!.id),"A shift already has an open request.");s.requests.unshift({id:uid(),type:"swap",requester:who.id,shift:x!.id,otherShift:y!.id,note:clean(p.note,250),status:"pending",created:new Date().toISOString()});ping(s,y!.person,who.name+" requested a shift swap.");}
 else if(a==="consentSwap"){const r=s.requests.find(x=>x.id===p.id);check(r&&r.status==="pending"&&r.type==="swap"&&shift(r.otherShift!)?.person===who.id,"Swap request unavailable.");if(p.accept){(r as any).consented=true;ping(s,"management","A swap is ready for approval.");}else{r!.status="denied";ping(s,r!.requester,"Your swap was declined.");}}
 else if(a==="timeoff"){check(dateOk(p.from)&&dateOk(p.to)&&p.from<=p.to&&p.from>=today(),"Choose a valid upcoming date range.");check(!p.start&&!p.end||p.from===p.to&&validSlot(p),"Partial-day time off needs a valid same-day interval.");s.requests.unshift({id:uid(),type:"timeoff",requester:who.id,from:p.from,to:p.to,start:p.start||undefined,end:p.end||undefined,note:clean(p.note,300),status:"pending",created:new Date().toISOString()});ping(s,"management",who.name+" requested time off.");}
 else if(a==="cancelRequest"){const r=s.requests.find(x=>x.id===p.id);check(r&&r.requester===who.id&&r.status==="pending","Request cannot be cancelled.");r!.status="cancelled";}
 else if(a==="decide"){manager();const r=s.requests.find(x=>x.id===p.id);check(r&&r.status==="pending","Request no longer pending.");if(!p.approve){r!.status="denied";}else{if(r!.type==="pickup"){const x=shift(r!.shift!);check(x&&s.offers.some(o=>o.shift===x!.id)&&staff(r!.requester),"Offered shift is no longer available.");check(!conflicts({...x!,person:r!.requester},s.published,s.staff,s.requests).some(v=>v!=="Outside availability"),"The instructor has a scheduling conflict.");const old=x!.person;assign(x!.id,r!.requester);ping(s,old,"Your offered shift was reassigned.");}if(r!.type==="swap"){check((r as any).consented,"The other employee must accept the swap before approval.");const x=shift(r!.shift!),y=shift(r!.otherShift!);check(x&&y&&x.person===r!.requester&&staff(y.person)&&staff(x.person),"Swap shifts no longer available.");const remaining=s.published.filter(z=>z.id!==x!.id&&z.id!==y!.id);check(!conflicts({...x!,person:y!.person},remaining,s.staff,s.requests).some(v=>v!=="Outside availability")&&!conflicts({...y!,person:x!.person},remaining,s.staff,s.requests).some(v=>v!=="Outside availability"),"Swap would create a scheduling conflict.");const other=y!.person;assign(y!.id,x!.person);assign(x!.id,other);ping(s,other,"Your shift swap was approved.");}r!.status="approved";}ping(s,r!.requester,"Your "+(r!.type==="timeoff"?"time-off":r!.type==="swap"?"swap":"pickup")+" request was "+r!.status+".");}
 else if(a==="settings"){manager();check(clean(p.center),"Center name is required.");s.center=clean(p.center,100);}
 else if(a==="clearDemo"){check(isAdmin&&who.id===owner.id&&s.demo,"Only management can clear sample data.");const ids=new Set(s.staff.filter(x=>x.sample).map(x=>x.id));s.staff=s.staff.filter(x=>!x.sample);s.drafts=[];s.published=[];s.offers=[];s.requests=[];s.notifications=[];s.publishedWeeks=[];s.demo=false;}
 else throw new Error("Unknown action.");
 if(a==="publish"||a==="decide"||a==="pickup"){
   const changed=s.published.filter(x=>!before.some(y=>x.id===y.id&&x.person===y.person&&x.date===y.date&&x.start===y.start&&x.end===y.end))
   if(a==="pickup"&&shift(p.shift))changed.push({...shift(p.shift)!,person:who.id})
   const emails=new Set(changed.map(x=>staff(x.person)?.email).filter(Boolean))
   await Promise.all([...emails].map(async email=>{
    const result=await db.from("staffline_workspace").select("id,roster:data->staff,shifts:data->published").contains("data",{staff:[{email,active:true}]})
    check(!result.error,"Could not check cross-center coverage. Try again.")
    for(const other of result.data||[]){
     if(Number(other.id)===l.scope.centerId)continue
     const person=(other.roster as Person[]).find(x=>x.email===email&&x.active)
     if(!person)continue
     check(!changed.some(x=>staff(x.person)?.email===email&&(other.shifts as Shift[]).some(y=>y.person===person.id&&x.date===y.date&&x.start<y.end&&y.start<x.end)),"A shift overlaps published hours at another center. Review the times.")
    }
   }))
 }
 const res=await db.from("staffline_workspace").update({data:{...s,calendar:undefined},revision:row.revision+1}).eq("id",l.scope.centerId).eq("revision",row.revision).select("revision");
 if(res.error?.code==="23505")return json({error:"That center name is already in use."},400);
 if(res.error)return json({error:"Unable to save the schedule."},503);
 if(res.data.length!==1)return json({error:"Someone else updated the schedule. Refresh and try again."},409);
 const mailWarning=(a==="publish"||a==="decide")?await notifyChanges(db,l.mail,s,before,l.scope.centerId,row.revision+1).catch(()=>"Email delivery could not be confirmed. Please contact affected staff."):undefined
 const actual=s.staff.find(x=>x.id===who.id)||s.staff.find(x=>x.id===owner.id)!;if(s.calendar){delete s.calendar;try{await attachCalendar(l,actual)}catch{}}return json({...snapshot(s,s.staff.find(x=>x.id===owner.id)!,actual,row.revision+1),...l.scope,mailWarning,centers:l.scope.centers.map(c=>c.id===l.scope.centerId?{...c,center:s.center}:c)});
 }catch(e){return json({error:(e as Error).message},400);}
}

async function notifyChanges(db:Exclude<Awaited<ReturnType<typeof load>>,{error:Response}>['db'],mail:{key?:string;from?:string;useBrevo:boolean},s:State,before:Shift[],center:number,revision:number){
 const signature=(x:Shift)=>JSON.stringify([x.date,x.start,x.end,x.note||""])
 const describe=(x:Shift)=>x.date+" · "+range(x)
 const changes=s.staff.flatMap(person=>{
   if(!person.active||person.sample||!person.email)return []
   const old=before.filter(x=>x.person===person.id)
   const next=s.published.filter(x=>x.person===person.id)
   if(JSON.stringify(old.map(signature).sort())===JSON.stringify(next.map(signature).sort()))return []
   const lines:string[]=[]
   for(const shift of old){
     const updated=next.find(x=>x.id===shift.id)
     if(!updated)lines.push("Removed: "+describe(shift))
     else if(signature(updated)!==signature(shift))lines.push(describe(shift)===describe(updated)?"Notes updated: "+describe(shift):"Changed: "+describe(shift)+" to "+describe(updated))
   }
   for(const shift of next)if(!old.some(x=>x.id===shift.id))lines.push("Added: "+describe(shift))
   return [{from:mail.from,to:[person.email.toLowerCase()],subject:"Staffline schedule update · "+s.center.replace(/[\r\n]/g," "),
    text:["Your published schedule at "+s.center+" has changed.","",...lines,"","Times are local to the center. Sign in for details:","https://staffline-six.vercel.app/?center="+center].join("\n")}]
 })
 for(let i=0;i<changes.length;i+=100){
   const batch=changes.slice(i,i+100)
   const {data,error}=await db.from("staffline_recipients").select("email").in("email",batch.map(m=>m.to[0]))
   if(error)throw error
   const messages=batch.filter(m=>data.some(x=>x.email===m.to[0]))
   if(!messages.length)continue
   if(!mail.key||!mail.from)return "Email alerts are not configured. Please notify affected staff."
   if(mail.useBrevo){
     // Only recipient addresses and the sign-in link leave Staffline.
     const link="https://staffline-six.vercel.app/?center="+center
     const response=await fetch("https://api.brevo.com/v3/smtp/email",{
       method:"POST",headers:{"Content-Type":"application/json","api-key":mail.key},
       body:JSON.stringify({
         sender:{email:mail.from,name:"Staffline"},
         subject:"Your Staffline schedule has changed",
         textContent:"Your published schedule has changed. Sign in to review your shifts: "+link,
         htmlContent:'<html><body><p>Your published schedule has changed.</p><p><a href="'+link+'">Sign in to review your shifts</a></p></body></html>',
         messageVersions:messages.map(m=>({to:[{email:m.to[0]}]}))
       }),signal:AbortSignal.timeout(6500)
     })
     if(!response.ok)throw Error("Email delivery failed")
     continue
   }
   const response=await fetch("https://api.resend.com/emails/batch",{
     method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+mail.key,"Idempotency-Key":"staffline-"+center+"-"+revision+"-"+i},
     body:JSON.stringify(messages),signal:AbortSignal.timeout(6500)
   })
   if(!response.ok)throw Error("Email delivery failed")
 }
}
