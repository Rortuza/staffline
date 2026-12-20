"use client"
import {createClient,type SupabaseClient} from '@supabase/supabase-js'
import {useState,type FormEvent} from 'react'
let client:SupabaseClient|undefined
function auth(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
 if(!url||!key)throw Error("Supabase connection pending. Ask your director to complete setup.")
 if(!client){
   client=createClient(url,key)
   client.auth.onAuthStateChange((event,session)=>{
     if(event==='SIGNED_OUT'||(event==='SIGNED_IN'&&session&&current&&session.user.id!==current))window.location.replace('/')
   })
 }
 return client.auth
}
let current=''
export async function request(url:string,options:RequestInit={}){
 const {data:{session}}=await auth().getSession()
 if(!session)throw Error('Sign in to view your schedule.')
 current=session.user.id
 const headers=new Headers(options.headers)
 headers.set('Authorization','Bearer '+session.access_token)
 const res=await fetch(url,{...options,headers})
 if(res.status===401)await signOut()
 return res
}
export async function signOut(){
 try{await auth().signOut({scope:'local'})}finally{window.location.replace('/')}
}
export function Login({error}:{error:string}){
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 async function submit(e:FormEvent<HTMLFormElement>){
   e.preventDefault()
   const form=new FormData(e.currentTarget),email=String(form.get('email')).trim(),password=String(form.get('password'))
   const mode=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')
   setBusy(true)
   try{
    const service=auth()
    if(mode==='link'){
      const result=await service.signInWithOtp({email,options:{emailRedirectTo:location.origin}})
      if(result.error)throw result.error
      setMessage('Check your email for a sign-in link. Only active staff can view schedules.')
    }else{
      if(!password)throw Error('Enter a password or choose the email link option.')
      const result=mode==='join'?await service.signUp({email,password,options:{emailRedirectTo:location.origin}}):await service.signInWithPassword({email,password})
      if(result.error)throw result.error
      if(result.data.session)location.replace('/')
      else setMessage('Check your inbox to confirm your email, then sign in.')
    }
   }catch(e){setMessage((e as Error).message)}finally{setBusy(false)}
 }
 return <form className="login" onSubmit={submit}>
  <p role="status">{message||error}</p>
  <label className="field">Staff email<input name="email" type="email" autoComplete="email" required/></label>
  <label className="field">Password<input name="password" type="password" autoComplete="current-password"/></label>
  <button className="primary" disabled={busy} value="login">Sign in</button>
  <button className="secondary" disabled={busy} value="link">Email me a sign-in link</button>
  <button className="secondary" disabled={busy} value="join">Create account</button>
 </form>
}
