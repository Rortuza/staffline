export const dynamic="force-dynamic"
async function proxy(req:Request){
 const auth=req.headers.get("authorization")
 if(!auth?.startsWith("Bearer "))return Response.json({error:"Please sign in."},{status:401})
 const base=process.env.NEXT_PUBLIC_SUPABASE_URL
 if(!base)return Response.json({error:"Connection pending."},{status:503})
 const response=await fetch(base+"/functions/v1/staffline"+new URL(req.url).search,{
  method:req.method,headers:{authorization:auth,"Content-Type":"application/json",apikey:process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!},
  redirect:"error",cache:"no-store",body:req.method==="POST"?await req.text():undefined
 })
 return new Response(response.body,{status:response.status,headers:{"Cache-Control":"no-store","Content-Type":"application/json"}})
}
export {proxy as GET,proxy as POST}
