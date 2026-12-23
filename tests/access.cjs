const assert = require("node:assert/strict")
const {GET,POST}=require('../out/supabase/functions/staffline/handlers.js')
Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:'https://test.invalid',SUPABASE_SECRET_KEY:'test-only',STAFFLINE_DIRECTOR_EMAIL:'director@example.org'})
const profiles={},sent=[]
let useBrevo=true
global.Deno={env:{get:k=>k==='BREVO_API_KEY'&&!useBrevo?undefined:'test'}}
let row
const rows=[]
global.fetch=async (url,opts)=>{
 const path=new URL(url).pathname
 if(path==='/auth/v1/user'){
  const id=new Headers(opts.headers).get('authorization').split(' ')[1]
  return Response.json({id,email:id+'@example.org',email_confirmed_at:id==='unverified'?null:'2026-01-01'})
 }
 if(path==='/rest/v1/staffline_calendar')return Response.json([])
 if(path==='/rest/v1/staffline_profiles'){
   if(opts.method==='POST'){
    const {user_id,...info}=JSON.parse(opts.body)
    profiles[user_id]=info
    return new Response(null,{status:201})
   }
   return Response.json([profiles[new URL(url).searchParams.get("user_id").slice(3)]].filter(Boolean))
 }
 if(path==='/rest/v1/staffline_recipients')return Response.json(Object.keys(profiles).filter(id=>profiles[id].alerts).map(id=>({email:id+'@example.org'})))
 if(path==='/v3/smtp/email'){
   const msg=JSON.parse(opts.body)
   assert.ok(!/2099|13:00|private|Sudbury|555-555/.test(opts.body))
   assert.ok(msg.textContent.includes("https://staffline-six.vercel.app/?center=2"))
   for(const version of msg.messageVersions){
     assert.equal(version.to.length,1)
     sent.push({to:[version.to[0].email]})
   }
   return Response.json({messageIds:['a','b']},{status:201})
 }
 if(path==='/emails/batch'){sent.push(...JSON.parse(opts.body));return Response.json({})}
 if(path==="/rest/v1/staffline_director")return Response.json([{email:"director@example.org"}])
 assert.equal(path,'/rest/v1/staffline_workspace')
 const query=new URL(url).searchParams
 const selected=rows.find(x=>'eq.'+x.id===query.get("id"))
 if(opts.method==='POST'){
   const body=JSON.parse(opts.body)
   const created={...body,id:body.id||rows.length+1,revision:0}
   rows.push(created)
   row=rows[0]
   return Response.json({id:created.id})
 }
 if(opts.method==='PATCH'){
   Object.assign(selected,JSON.parse(opts.body))
   return Response.json([{revision:selected.revision}])
 }
 if(query.has("id"))return Response.json(selected?[selected]:[])
 const filter=JSON.parse(query.get("data").slice(3)).staff[0]
 return Response.json(rows.filter(x=>x.data.staff.some(p=>p.email===filter.email&&p.active)).map(x=>({id:x.id,center:x.data.center,roster:x.data.staff,shifts:x.data.published})))
}
function call(id,body,center=1){
 const headers={'Content-Type':'application/json'}
 if(id)headers.Authorization='Bearer '+id
 const req=new Request('https://staffline.invalid/api/state?center='+center,{headers,method:body?'POST':'GET',body:JSON.stringify(body)})
 return body?POST(req):GET(req)
}
;(async()=>{
 assert.equal((await call()).status,401)
 assert.equal((await call('unverified')).status,401)
 assert.equal((await call('unknown')).status,403)
 assert.equal(row,undefined)
 assert.equal((await call('director')).status,200)
 assert.equal(row.data.staff[0].role,'CD')
 assert.equal((await call('unknown')).status,403)
 const save={action:'saveProfile',payload:{full_name:'Director',phone:'555-555-0123',user_id:'tester'}}
 assert.equal((await (await call('director')).json()).profile,null)
 assert.equal((await call('director',{action:'saveProfile',payload:{full_name:'bad'}})).status,400)
 assert.equal((await (await call('director',save)).json()).profile.phone,save.payload.phone)
 assert.equal(profiles.tester,undefined)
 const prefs={...save,payload:{...save.payload,preferred_name:"  Alex   K  ",calendar_view:"Roster"}}
 assert.equal((await call("director",prefs)).status,200)
 assert.equal((await (await call("director")).json()).profile.preferred_name,"Alex K")
 assert.equal((await call("director",{...save,payload:{...prefs.payload,calendar_view:"bad"}})).status,400)
 assert.equal((await (await call("director",save)).json()).profile.calendar_view,"Roster")
 const add={action:'savePerson',payload:{name:'Tester',role:'Lead',email:'tester@example.org'},revision:0}
 assert.equal((await call('director',add)).status,200)
 const view=await (await call('tester')).json()
 assert.equal(view.profile,null)
 assert.ok(!JSON.stringify(view).includes(save.payload.phone))
 assert.equal(view.actor.role,'Lead')
 assert.equal(view.data.staff[0].email,'')
 assert.equal((await call('tester',{...add,revision:1})).status,400)
 assert.equal((await call('tester',{...add,as:row.data.staff[0].id,revision:1})).status,400)
 assert.equal((await call('director',add)).status,400)
 const create={action:'createCenter',payload:{center:'Sudbury-Wayland',directorEmail:'host@example.org'},revision:1}
 assert.equal((await call('tester',create)).status,400)
 const created=await (await call('director',create)).json()
 assert.equal(created.centerId,1)
 assert.equal(created.centers.length,1)
 assert.equal((await call('director',undefined,2)).status,403)
 assert.equal((await call('host',undefined,1)).status,403)
 assert.equal((await call('tester',add,2)).status,403)
 const grant={...add,payload:{name:"Guest",email:"director@example.org",role:"Coverage"}}
 assert.equal((await call('host',grant,2)).status,200)
 assert.equal((await call("host",save,2)).status,200)
 const host=rows[1].data.staff[0]
 const shift={id:'shift',person:host.id,date:'2099-01-01',start:'13:00',end:'15:00',note:'private'}
 rows[1].data.published=[shift,{...shift,id:"hidden"}]
 rows[1].data.drafts=structuredClone(rows[1].data.published)
 rows[1].data.offers=[{shift:'shift',by:host.id}]
 const guest=await (await call('director',undefined,2)).json()
 assert.equal(guest.actor.role,'Coverage')
 assert.equal(guest.canCreate,false)
 assert.equal(guest.data.staff.length,1)
 assert.equal(guest.data.published.length,1)
 assert.equal(guest.data.published[0].note,'')
 assert.equal(guest.data.published[0].person,'')
 assert.equal((await call('director',{action:'settings',payload:{center:'Test'},revision:1},2)).status,403)
 assert.equal((await call('director',{action:'pickup',payload:{shift:'shift'},revision:1},2)).status,200)
 assert.equal(rows[1].data.published[0].person,host.id)
 const id=rows[1].data.requests[0].id
 assert.equal((await call('director',{action:'decide',payload:{id,approve:true},revision:2},2)).status,403)
 assert.equal((await call('host',{action:'decide',payload:{id,approve:true},revision:2},2)).status,200)
 assert.equal(rows[1].data.published[0].person,guest.actor.id)
 assert.equal(rows[0].data.center,'Acton-Concord')
 assert.equal(rows[1].data.center,'Sudbury-Wayland')
 assert.deepEqual(sent.map(x=>x.to[0]).sort(),['director@example.org','host@example.org'])
 assert.ok(!JSON.stringify(sent).includes("private"))
 const publish={action:"publish",payload:{week:shift.date},revision:3}
 assert.equal((await call("host",publish,2)).status,200)
 assert.equal(sent.length,2)
 useBrevo=false
 profiles.director.alerts=false
 rows[1].data.drafts=[]
 assert.equal((await call("host",{...publish,revision:4},2)).status,200)
 assert.equal(sent.length,3)
 assert.equal(sent[2].to[0],"host@example.org")
 const id0=row.data.staff[0].id
 const plan={rules:[{day:0,start:'15:00',end:'17:00',need:1,skill:'Algebra'}],team:[{id:id0,target:12,rate:27,skills:['Algebra']}]}
 const post=(user,action,payload)=>call(user,{action,payload,revision:row.revision})
 assert.equal((await post('tester','savePlan',plan)).status,400)
 assert.equal((await post('director','savePlan',plan)).status,200)
 assert.equal((await (await call('tester')).json()).data.plan,undefined)
 assert.equal((await post('director','savePerson',{...add.payload,email:"helper@example.org",role:"ACD"})).status,200)
 assert.equal((await (await call('helper')).json()).data.plan.team[0].rate,undefined)
 assert.equal((await post('helper','savePerson',{...add.payload,email:"fake@example.org",role:"CD"})).status,400)
 assert.equal((await post('helper','savePlan',{...plan,team:[{...plan.team[0],rate:1}]})).status,200)
 assert.equal(row.data.plan.team[0].rate,27)
 row.data.staff[0].availability[0]={start:'14:00',end:'17:00'}
 const week='2099-01-05'
 assert.equal((await post('tester','generateWeek',{week})).status,400)
 assert.equal((await post('director','generateWeek',{week})).status,200)
 assert.equal(row.data.drafts.length,1)
 assert.equal(row.data.published.length,0)
 assert.equal(sent.length,3)
 rows[1].data.published=[{...row.data.drafts[0],person:guest.actor.id}]
 const blocked=await post('director','publish',{week})
 assert.match((await blocked.json()).error,/another center/)
 assert.equal(row.data.published.length,0)
 assert.equal(sent.length,3)
 console.log('Planning permissions, draft isolation and cross-center overlap checks passed')
 console.log('Profiles and targeted schedule emails passed')
 console.log('Center creation, isolation and per-center roles passed')
 console.log('Access and revision checks passed')
})()
