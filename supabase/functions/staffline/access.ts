import {createClient} from '@supabase/supabase-js'
import {emptyPerson,type State} from '../../../app/model'
export async function load(req:Request){
 const fail=(error:string,status:number)=>({error:Response.json({error},{status,headers:{"Cache-Control":"no-store"}})})
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL, key=process.env.SUPABASE_SECRET_KEY

 if(!url||!key)return fail("Staffline setup is incomplete.",503)
 const token=req.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
 if(!token)return fail("Please sign in.",401)
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}})
 const {data:{user},error}=await db.auth.getUser(token)
 if(error||!user?.email||!user.email_confirmed_at)return fail("Sign in with a verified email.",401)
 const email=user.email.toLowerCase()
 const table='staffline_workspace'
 const read=()=>db.from(table).select('revision,data').eq('id',1).maybeSingle()
 let result=await read()
 if(result.error)return fail("Could not read the schedule. Check the database setup.",503)
 if(!result.data){
   const {data:director}=await db.from('staffline_director').select('email').eq('id',1).maybeSingle()
   if(email!==director?.email)return fail("The director must set up this center first.",403)
   const data:State={demo:false,center:"Acton-Concord",staff:[emptyPerson("Center Director",email,"CD","slate")],drafts:[],published:[],publishedWeeks:[],offers:[],requests:[],notifications:[]}
   const insert=await db.from(table).insert({id:1,data})
   if(insert.error&&insert.error.code!=="23505")return fail("Workspace setup failed.",503)
   result=await read()
 }
 if(!result.data)return fail("Workspace unavailable.",503)
 const row=result.data,data=row.data as State
 const owner=data.staff.find(p=>p.active&&p.email.toLowerCase()===email)
 if(!owner)return fail("Ask the director to add your verified email to Staff.",403)
 return {db,row,data,owner}
}
