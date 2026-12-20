import { env } from "cloudflare:workers";
import { getChatGPTUser } from "../../chatgpt-auth";
import { seed,uid,colors,emptyPerson,weekOf,inWeek,addDays,conflicts,today, type State,type Person,type Shift,type RequestItem,type Slot,type Snapshot,type Role } from "../../model";
export const dynamic="force-dynamic";
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const admin=(p:Person)=>p.role!=="Instructor";
const check=(ok:unknown,message:string)=>{if(!ok)throw new Error(message);};
const dateOk=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+"T12:00:00Z"));
const timeOk=(v:unknown):v is string=>typeof v==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const validSlot=(s:any):s is Slot=>s&&timeOk(s.start)&&timeOk(s.end)&&s.start<s.end;
const clean=(v:unknown,max=300)=>typeof v==="string"?v.trim().slice(0,max):"";
const validRole=(v:any):v is Role=>["CD","ACD","Instructor"].includes(v);
const ping=(s:State,person:string,text:string)=>{s.notifications.unshift({id:uid(),person,text,at:new Date().toISOString()});s.notifications=s.notifications.slice(0,250);};
async function load(){
 const user=await getChatGPTUser();if(!user)return {error:json({error:"Sign in to access Staffline."},401)};
 const db=env.DB;if(!db)return {error:json({error:"Database is unavailable."},503)};
 let row=await db.prepare("SELECT revision,data FROM workspace WHERE id=1").first<{revision:number;data:string}>();
 if(!row){const initial=seed(user.fullName||"Center Director",user.email.toLowerCase());await db.prepare("INSERT OR IGNORE INTO workspace(id,revision,data) VALUES(1,0,?)").bind(JSON.stringify(initial)).run();row=await db.prepare("SELECT revision,data FROM workspace WHERE id=1").first<{revision:number;data:string}>();}
 const data=JSON.parse(row!.data) as State;const owner=data.staff.find(p=>p.active&&p.email.toLowerCase()===user.email.toLowerCase());
 if(!owner)return {error:json({error:"Your account has not been added to this center. Ask your CD or ACD to add your sign-in email."},403)};
 return {db,row:row!,data,owner};
}
function actorFor(s:State,owner:Person,as:unknown){if(as&&as!==owner.id){const p=s.staff.find(x=>x.id===as);check(admin(owner)&&s.demo&&p?.sample&&p.active,"Preview is only available for sample staff.");return p!;}return owner;}
function snapshot(data:State,owner:Person,actor:Person,revision:number):Snapshot{
 const view=structuredClone(data);
 if(!admin(actor)){view.drafts=[];view.offers=view.offers.map(o=>({...o,pending:data.requests.some(r=>r.shift===o.shift&&r.status==="pending")}));view.staff=view.staff.map(p=>p.id===actor.id?p:{...p,email:"",availability:{},overrides:{}});view.requests=view.requests.filter(r=>r.requester===actor.id||r.type==="swap"&&view.published.some(x=>x.id===r.otherShift&&x.person===actor.id));}
 view.notifications=view.notifications.filter(n=>n.person==="all"||n.person===actor.id||admin(actor)&&n.person==="management");
 return{data:view,actor,owner,revision,preview:actor.id!==owner.id};
}
export async function GET(req:Request){const l=await load();if(l.error)return l.error;try{const actor=actorFor(l.data!,l.owner!,new URL(req.url).searchParams.get("as"));return json(snapshot(l.data!,l.owner!,actor,l.row!.revision));}catch(e){return json({error:(e as Error).message},400);}}
export async function POST(req:Request){
 if(req.headers.get("origin")&&req.headers.get("origin")!==new URL(req.url).origin)return json({error:"Invalid origin."},403);
 const l=await load();if(l.error)return l.error;const {data:s,owner,db,row}=l as Required<Omit<typeof l,"error">>;
 try{
 const body=await req.json() as any,a=body.action,p=body.payload||{},who=actorFor(s,owner,body.as);const isAdmin=admin(who);
 check(body.revision===row.revision,"The schedule changed. Refresh and try again.");
 const manager=()=>check(isAdmin,"Management permission required.");
 const staff=(id:string)=>s.staff.find(x=>x.id===id&&x.active);
 const shift=(id:string)=>s.published.find(x=>x.id===id);
 const pending=(id:string)=>s.requests.some(r=>r.status==="pending"&&(r.shift===id||r.otherShift===id));
 const cancelShift=(id:string)=>{s.offers=s.offers.filter(o=>o.shift!==id);s.requests.forEach(r=>{if(r.status==="pending"&&(r.shift===id||r.otherShift===id))r.status="cancelled";});};
 const assign=(id:string,person:string)=>{const x=shift(id);if(x)x.person=person;const d=s.drafts.find(x=>x.id===id);if(d)d.person=person;cancelShift(id);};
 if(a==="saveShift"){manager();check(staff(p.person),"Choose an active employee.");check(dateOk(p.date)&&validSlot(p),"Enter a date and a valid same-day shift.");const x:Shift={id:p.id||uid(),person:p.person,date:p.date,start:p.start,end:p.end,note:clean(p.note,200)};const i=s.drafts.findIndex(y=>y.id===x.id);if(i>=0)s.drafts[i]=x;else {s.drafts.push(x);const repeat=Number(p.repeat||1);check(Number.isInteger(repeat)&&repeat>=1&&repeat<=12,"Choose between 1 and 12 weeks.");for(let k=1;k<repeat;k++)s.drafts.push({...x,id:uid(),date:addDays(x.date,k*7)});}}
 else if(a==="deleteShift"){manager();s.drafts=s.drafts.filter(x=>x.id!==p.id);}
 else if(a==="copyWeek"){manager();check(dateOk(p.week),"Choose a valid week.");const w=weekOf(p.week);check(!s.drafts.some(x=>inWeek(x,w)),"This week already contains shifts. Clear those drafts before copying.");const previous=addDays(w,-7);s.drafts.push(...s.drafts.filter(x=>inWeek(x,previous)&&staff(x.person)).map(x=>({...x,id:uid(),date:addDays(x.date,7)})));}
 else if(a==="publish"){manager();check(dateOk(p.week),"Invalid week.");const w=weekOf(p.week),next=s.drafts.filter(x=>inWeek(x,w)&&staff(x.person));for(const old of s.published.filter(x=>inWeek(x,w))){const n=next.find(x=>x.id===old.id);if(!n||JSON.stringify(n)!==JSON.stringify(old))cancelShift(old.id);}
 s.published=[...s.published.filter(x=>!inWeek(x,w)),...structuredClone(next)];if(!s.publishedWeeks.includes(w))s.publishedWeeks.push(w);ping(s,"all","Schedule for "+w+" has been published.");}
 else if(a==="savePerson"){manager();check(clean(p.name)&&validRole(p.role),"Name and role are required.");const email=clean(p.email,180).toLowerCase();check(!email||/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),"Enter a valid email.");check(!email||!s.staff.some(x=>x.email===email&&x.id!==p.id),"This email is already registered.");
 const existing=s.staff.find(x=>x.id===p.id);if(existing){check(existing.id!==owner.id||p.role===owner.role&&email===owner.email,"You cannot modify your own access role or email.");check(existing.id!==s.staff[0].id||p.role==="CD"&&email===existing.email,"The founding CD account cannot be reassigned.");Object.assign(existing,{name:clean(p.name,80),role:p.role,email,active:true,sample:existing.sample&&!email});}else{check(email||s.demo,"An email is required for live employees.");s.staff.push({...emptyPerson(clean(p.name,80),email,p.role,colors[s.staff.length%colors.length]),sample:!email});}}
 else if(a==="deactivate"){manager();check(p.id!==owner.id&&p.id!==s.staff[0].id,"You cannot deactivate yourself or the founding director.");const x=staff(p.id);check(x,"Employee not found.");check(!s.drafts.some(y=>y.person===x!.id&&y.date>=today())&&!s.published.some(y=>y.person===x!.id&&y.date>=today()),"Remove and publish this employee's future shifts before deactivating.");x!.active=false;}
 else if(a==="availability"){const target=staff(p.id||who.id);check(target&&(isAdmin||target.id===who.id),"Employee not found.");check(p.availability&&p.overrides,"Invalid availability.");for(const [k,v] of Object.entries(p.availability)){check(/^[0-6]$/.test(k)&&(v===null||validSlot(v)),"Invalid weekly availability.");}for(const [k,v] of Object.entries(p.overrides)){check(dateOk(k)&&(v===null||validSlot(v)),"Invalid date override.");}target!.availability=p.availability;target!.overrides=p.overrides;ping(s,"management",target!.name+" updated availability.");}
 else if(a==="offer"){const x=shift(p.shift);check(x&&x.person===who.id&&x.date>=today(),"You can only offer your own upcoming published shift.");check(!s.offers.some(o=>o.shift===x!.id)&&!pending(x!.id),"This shift already has a coverage request.");s.offers.push({shift:x!.id,by:who.id,created:new Date().toISOString()});ping(s,"all",who.name+" offered a shift on "+x!.date+".");}
 else if(a==="withdraw"){const o=s.offers.find(o=>o.shift===p.shift);check(o&&(o.by===who.id||isAdmin),"Offer not found.");cancelShift(p.shift);}
 else if(a==="pickup"){const x=shift(p.shift);check(x&&x.date>=today()&&s.offers.some(o=>o.shift===x!.id)&&x.person!==who.id,"This shift is not available.");check(!pending(x!.id),"A request is already pending.");check(!conflicts({...x!,person:who.id},s.published,s.staff,s.requests).includes("Overlapping shift"),"This shift overlaps your schedule.");s.requests.unshift({id:uid(),type:"pickup",requester:who.id,shift:x!.id,note:"",status:"pending",created:new Date().toISOString()});ping(s,"management",who.name+" requested shift coverage.");}
 else if(a==="swap"){const x=shift(p.shift),y=shift(p.otherShift);check(x&&y&&x.person===who.id&&y.person!==who.id&&x.date>=today()&&y.date>=today(),"Select your shift and a coworker's upcoming shift.");check(!pending(x!.id)&&!pending(y!.id)&&!s.offers.some(o=>o.shift===x!.id||o.shift===y!.id),"A shift already has an open request.");s.requests.unshift({id:uid(),type:"swap",requester:who.id,shift:x!.id,otherShift:y!.id,note:clean(p.note,250),status:"pending",created:new Date().toISOString()});ping(s,y!.person,who.name+" requested a shift swap.");}
 else if(a==="consentSwap"){const r=s.requests.find(x=>x.id===p.id);check(r&&r.status==="pending"&&r.type==="swap"&&shift(r.otherShift!)?.person===who.id,"Swap request unavailable.");if(p.accept){(r as any).consented=true;ping(s,"management","A swap is ready for approval.");}else{r!.status="denied";ping(s,r!.requester,"Your swap was declined.");}}
 else if(a==="timeoff"){check(dateOk(p.from)&&dateOk(p.to)&&p.from<=p.to&&p.from>=today(),"Choose a valid upcoming date range.");check(!p.start&&!p.end||p.from===p.to&&validSlot(p),"Partial-day time off needs a valid same-day interval.");s.requests.unshift({id:uid(),type:"timeoff",requester:who.id,from:p.from,to:p.to,start:p.start||undefined,end:p.end||undefined,note:clean(p.note,300),status:"pending",created:new Date().toISOString()});ping(s,"management",who.name+" requested time off.");}
 else if(a==="cancelRequest"){const r=s.requests.find(x=>x.id===p.id);check(r&&r.requester===who.id&&r.status==="pending","Request cannot be cancelled.");r!.status="cancelled";}
 else if(a==="decide"){manager();const r=s.requests.find(x=>x.id===p.id);check(r&&r.status==="pending","Request no longer pending.");if(!p.approve){r!.status="denied";}else{if(r!.type==="pickup"){const x=shift(r!.shift!);check(x&&s.offers.some(o=>o.shift===x!.id)&&staff(r!.requester),"Offered shift is no longer available.");check(!conflicts({...x!,person:r!.requester},s.published,s.staff,s.requests).some(v=>v!=="Outside availability"),"The instructor has a scheduling conflict.");const old=x!.person;assign(x!.id,r!.requester);ping(s,old,"Your offered shift was reassigned.");}if(r!.type==="swap"){check((r as any).consented,"The other employee must accept the swap before approval.");const x=shift(r!.shift!),y=shift(r!.otherShift!);check(x&&y&&x.person===r!.requester&&staff(y.person)&&staff(x.person),"Swap shifts no longer available.");const remaining=s.published.filter(z=>z.id!==x!.id&&z.id!==y!.id);check(!conflicts({...x!,person:y!.person},remaining,s.staff,s.requests).some(v=>v!=="Outside availability")&&!conflicts({...y!,person:x!.person},remaining,s.staff,s.requests).some(v=>v!=="Outside availability"),"Swap would create a scheduling conflict.");const other=y!.person;assign(y!.id,x!.person);assign(x!.id,other);ping(s,other,"Your shift swap was approved.");}r!.status="approved";}ping(s,r!.requester,"Your "+(r!.type==="timeoff"?"time-off":r!.type==="swap"?"swap":"pickup")+" request was "+r!.status+".");}
 else if(a==="settings"){manager();check(clean(p.center),"Center name is required.");s.center=clean(p.center,100);}
 else if(a==="clearDemo"){check(isAdmin&&who.id===owner.id&&s.demo,"Only management can clear sample data.");const ids=new Set(s.staff.filter(x=>x.sample).map(x=>x.id));s.staff=s.staff.filter(x=>!x.sample);s.drafts=[];s.published=[];s.offers=[];s.requests=[];s.notifications=[];s.publishedWeeks=[];s.demo=false;}
 else throw new Error("Unknown action.");
 const res=await db.prepare("UPDATE workspace SET revision=revision+1,data=? WHERE id=1 AND revision=?").bind(JSON.stringify(s),row.revision).run();if(res.meta.changes!==1)return json({error:"Someone else updated the schedule. Refresh and try again."},409);
 const actual=s.staff.find(x=>x.id===who.id)||s.staff.find(x=>x.id===owner.id)!;return json(snapshot(s,s.staff.find(x=>x.id===owner.id)!,actual,row.revision+1));
 }catch(e){return json({error:(e as Error).message},400);}
}
