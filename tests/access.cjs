const assert = require("node:assert/strict")
const {GET,POST}=require('../out/supabase/functions/staffline/handlers.js')
Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:'https://test.invalid',SUPABASE_SECRET_KEY:'test-only',STAFFLINE_DIRECTOR_EMAIL:'director@example.org'})
let row
global.fetch=async (url,opts)=>{
 const path=new URL(url).pathname
 if(path==='/auth/v1/user'){
  const id=new Headers(opts.headers).get('authorization').split(' ')[1]
  return Response.json({id,email:id+'@example.org',email_confirmed_at:id==='unverified'?null:'2026-01-01'})
 }
 if(path==="/rest/v1/staffline_director")return Response.json([{email:"director@example.org"}])
 assert.equal(path,'/rest/v1/staffline_workspace')
 if(opts.method==='POST'){row=JSON.parse(opts.body);row.revision=0;return new Response(null,{status:201})}
 if(opts.method==='PATCH'){row=JSON.parse(opts.body);return Response.json([{revision:row.revision}])}
 return Response.json(row?[row]:[])
}
function call(id,body){
 const headers={'Content-Type':'application/json'}
 if(id)headers.Authorization='Bearer '+id
 const req=new Request('https://staffline.invalid/api/state',{headers,method:body?'POST':'GET',body:JSON.stringify(body)})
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
 const add={action:'savePerson',payload:{name:'Tester',role:'Instructor',email:'tester@example.org'},revision:0}
 assert.equal((await call('director',add)).status,200)
 const view=await (await call('tester')).json()
 assert.equal(view.actor.role,'Instructor')
 assert.equal(view.data.staff[0].email,'')
 assert.equal((await call('tester',{...add,revision:1})).status,400)
 assert.equal((await call('tester',{...add,as:row.data.staff[0].id,revision:1})).status,400)
 assert.equal((await call('director',add)).status,400)
 console.log('Access and revision checks passed')
})()
