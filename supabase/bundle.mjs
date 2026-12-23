import {readFileSync} from 'node:fs'
const read=file=>readFileSync(file,'utf8')
const render=(name,content)=>({name,content})
const files=[
 render('index.ts',`import {GET,POST} from "./handlers.ts"
Deno.serve((req:Request)=>req.method==="GET"?GET(req):req.method==="POST"?POST(req):new Response(null,{status:405}))`),
 render("model.ts",read("app/model.ts").replace('"./plus"','"./plus.ts"')),
 render("plus.ts",read("app/plus.ts").replace("'./model'","'./model.ts'")),
 ...['access.ts','calendar.ts','handlers.ts'].map(name=>render(name,read('supabase/functions/staffline/'+name)
 .replaceAll("../../../app/plus","./plus.ts").replace('"./calendar"','"./calendar.ts"').replaceAll('../../../app/model','./model.ts').replace('"./access"','"./access.ts"')
 .replace("'@supabase/supabase-js'","'npm:@supabase/supabase-js@2.120.1'")
 .replace('process.env.NEXT_PUBLIC_SUPABASE_URL','Deno.env.get("SUPABASE_URL")')
 .replace('process.env.SUPABASE_SECRET_KEY','Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")')))
]
console.log(JSON.stringify(files))
