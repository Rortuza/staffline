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
 const {data:director,error:directorError}=await db.from('staffline_director').select('email').eq('id',1).maybeSingle()
 if(directorError)return fail("Could not verify center administrator.",503)
 const founder=email===director?.email
 const list=()=>db.from(table).select('id,center:data->>center').contains('data',{staff:[{active:true,email}]}).order('id')
 let result=await list()
 if(result.error)return fail("Could not load your centers.",503)
 if(!result.data?.length&&founder){
   const insert=await db.from(table).insert({id:1,data:newCenter('Acton-Concord','Center Director',email)})
   if(insert.error&&insert.error.code!=="23505")return fail("Workspace setup failed.",503)
   result=await list()
 }
 const centers=(result.data||[]).map(x=>({id:Number(x.id),center:String(x.center)}))
 if(!centers.length)return fail("Ask your director to add your verified email to Staff.",403)
 const target=new URL(req.url).searchParams.get('center')
 const centerId=target===null?(req.method==='POST'?1:centers[0].id):Number(target)
 if(!centers.some(c=>c.id===centerId))return fail("You do not have access to this center.",403)
 const {data:row,error:readError}=await db.from(table).select('revision,data').eq('id',centerId).maybeSingle()
 if(readError||!row)return fail("Workspace unavailable.",503)
 const data=row.data as State
 const owner=data.staff.find(p=>p.active&&p.email.toLowerCase()===email)
 if(!owner)return fail("Access revoked.",403)
 const {data:profile,error:profileError}=await db.from('staffline_profiles').select('full_name,phone,alerts,preferred_name,calendar_view').eq('user_id',user.id).maybeSingle()
 if(profileError)return fail('Could not load your profile.',503)
 const env=(globalThis as any).Deno?.env
 const brevo=env?.get('BREVO_API_KEY')
 const mail={useBrevo:Boolean(brevo),key:brevo||env?.get('RESEND_API_KEY'),from:env?.get('STAFFLINE_FROM_EMAIL')}
 return {db,row,data,owner,userId:user.id,mail,scope:{profile,emailReady:Boolean(mail.key&&mail.from),centers,centerId,canCreate:founder&&owner.role==='CD'}}
}
export function newCenter(center:string,name:string,email:string):State{
 return {demo:false,center,staff:[emptyPerson(name,email,'CD','slate')],drafts:[],published:[],publishedWeeks:[],offers:[],requests:[],notifications:[]}
}
