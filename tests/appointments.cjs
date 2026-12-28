const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {runInNewContext}=require('node:vm')
const {calendarScript}=require('../out/app/calendar-script.js')
const {validateUpload,retain,visibleCalendar,configure}=require('../out/supabase/functions/staffline/calendar.js')
const {today,weekOf,matchTeacher}=require('../out/app/model.js')
const {sample,coverage,forecast,generate}=require('../out/app/plus.js')
const date=today(),week=weekOf(date)
const local=(d,zone,pattern)=>d.toLocaleString(pattern==='HH:mm'?'en-GB':'en-CA',{timeZone:zone,...(pattern==='HH:mm'?{hour:'2-digit',minute:'2-digit'}:{year:'numeric',month:'2-digit',day:'2-digit'})})
let payload,trigger,watch,updated
const event=(title,id,allDay=false)=>({getStartTime:()=>new Date(date+'T20:00Z'),getEndTime:()=>new Date(date+'T21:00Z'),getTitle:()=>title,getId:()=>id,isAllDayEvent:()=>allDay})
const google={
 Utilities:{formatDate:local,DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,s)=>Array.from(createHash('sha256').update(s).digest())},
 CalendarApp:{getCalendarById:id=>({getEvents:()=>[event('Avery Smith - Trevor','first'),event('Alex P. – Maya','second'),event('Holiday','3',true),event('Unrelated meeting','4')]})},
 LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock(){}})},
 UrlFetchApp:{fetch:(url,opts)=>{assert.equal(url,'https://staffline-six.vercel.app/api/state?calendar=sync');payload=JSON.parse(opts.payload);return {getResponseCode:()=>200,getContentText:()=>'{"ok":true}'}}},
 ScriptApp:{getProjectTriggers:()=>[],newTrigger:()=>({forUserCalendar(id){watch=id;return this},onEventUpdated(){updated=true;return this},timeBased(){return this},everyMinutes(n){trigger=n;return this},create(){}})}
}
runInNewContext(calendarScript('fake@example.org','test')+'\ninstallStaffline()',google)
assert.equal(trigger,15)
assert.equal(watch,'fake@example.org')
assert.equal(updated,true)
assert.equal(payload.skipped,1)
assert.equal(payload.events.length,2)
assert.ok(!JSON.stringify(payload).includes('Smith'))
const upload=validateUpload(payload)
assert.throws(()=>validateUpload({...payload,events:[{...payload.events[0],notes:'invalid'}]}))
assert.throws(()=>validateUpload({...payload,events:[{...payload.events[0],label:'Avery Smith'}]}))
const [one,two]=upload.events
assert.equal(one.label,'Avery S.')
const state=sample(week)
state.staff.forEach(p=>{p.sample=false;p.email=p.id+'@example.org'})
const [cd,a,b]=state.staff
a.name='Trevor Q'
a.role='Instructor'
b.name='Maya'
state.published=[a,b].map(p=>({person:p.id,date,start:'12:00',end:'19:00',note:'',id:p.id}))
assert.equal(matchTeacher(state,one),a.id)
b.name='Trevor P'
assert.equal(matchTeacher(state,one),'')
b.name='Maya'
const feed={...upload,version:'version',assigned:{},ratio:1}
assert.equal(visibleCalendar(feed,state,a).events.length,0)
assert.equal(visibleCalendar(feed,state,cd).events.length,2)
feed.assigned[one.id]={person:a.id,email:a.email}
feed.assigned[two.id]={person:b.id,email:b.email}
assert.deepEqual(visibleCalendar(feed,state,a).events.map(e=>e.label),['Avery S.'])
assert.equal(visibleCalendar(feed,state,a).events[0].teacher,'')
assert.equal(visibleCalendar({...feed,synced_at:'2020-01-01'},state,a).events.length,0)
assert.equal(visibleCalendar(feed,{...state,published:[]},a).events.length,0)
assert.deepEqual(retain(feed,[{...one,teacher:'Maya'}]).assigned,{})
assert.equal(retain(feed,[one,two]).version,'version')
state.calendar=visibleCalendar(feed,state,cd)
state.plan.rules=[]
assert.equal(coverage(state,[],date,one.start).rule.need,2)
assert.equal(forecast(state,[],week).length,2)
assert.equal(generate({...state,drafts:[],plan:undefined},week).length,2)
;(async()=>{
 const db={from:()=>({select:()=>({eq:()=>({maybeSingle:async()=>({data:feed})})})})}
 const list=[{id:one.id,person:cd.id},{id:two.id,person:b.id}]
 await assert.rejects(configure(db,1,'calendarPublish',{date,version:'version',list},state),/published shift/)
 await assert.rejects(configure(db,1,'calendarPublish',{date,version:'old',list},state),/changed/)
 const {Assignments}=require('../out/app/Assignments.js')
 const render=require('react-dom/server').renderToStaticMarkup
 const react=require('react')
 const working={...state,published:state.published.filter(x=>x.person!==a.id),staff:[cd,a,b,{...a,id:'hidden',active:false,name:'Inactive Test'},{...a,id:'fake',sample:true,name:'Sample Test'}]}
 const ui=render(react.createElement(Assignments,{snap:{actor:cd,owner:cd,data:{...working,calendar:visibleCalendar(feed,working,cd)}}}))
 assert.match(ui,/Scheduled for this time.*Maya.*Needs a published shift.*Trevor Q/)
 assert.doesNotMatch(ui,/Inactive Test|Sample Test/)
 let saved
 const fake={from:()=>({...db.from(),update:patch=>{saved=patch;const chain={eq:()=>chain,select:async()=>({data:[{}]})};return chain}})}
 const save=async(person,pending)=>configure(fake,1,'calendarPublish',{date,version:'version',list:[{id:one.id,person,pending},list[1]]},working)
 for(const id of ['hidden','fake','outside'])await assert.rejects(save(id,true),/active member/)
 await save(a.id,true)
 const pendingFeed={...feed,...saved}
 assert.equal(visibleCalendar(pendingFeed,working,cd).events[0].person,a.id)
 assert.equal(visibleCalendar(pendingFeed,state,cd).events[0].pending,true)
 assert.equal(visibleCalendar(pendingFeed,state,a).events.length,0)
 assert.equal(visibleCalendar(pendingFeed,state,b).events.length,1)
 working.published=state.published
 await save(a.id,false)
 assert.equal(visibleCalendar({...feed,...saved},state,a).events.length,1)
 await save('',false)
 assert.equal(visibleCalendar({...feed,...saved},state,cd).events[0].person,'')
 console.log('Roster picker, private assignments, shift checks and clearing passed')
 console.log('Calendar script, minimization, matching, publication, isolation, cancellation and demand checks passed')
})()
