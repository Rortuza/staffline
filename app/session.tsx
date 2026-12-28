"use client"
import {CalendarDays,CheckCircle2,Eye,EyeOff,MailCheck,TriangleAlert} from 'lucide-react'
import {callbackType,signupProblem,verifiedSignup} from './auth-flow'
import {createClient,type SupabaseClient} from '@supabase/supabase-js'
import {useEffect,useState,useRef,type ReactNode,type FormEvent} from 'react'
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

export function redirectVerification(){
 const type=callbackType(location.hash,location.search)
 if(type==='normal')return false
 location.replace('/verified'+(type==='signup'?location.hash:''))
 return true
}

function Frame({title,children,icon}:{title:string;children:ReactNode;icon?:ReactNode}){
 return <main className="auth-shell"><section className="auth-card">
  <div className="auth-brand"><span className="brand-mark"><CalendarDays size={21}/></span>staffline<span>.</span></div>
  {icon&&<div className="auth-symbol">{icon}</div>}
  <h1>{title}</h1>{children}
 </section></main>
}

export function Verification(){
 const [status,setStatus]=useState<'checking'|'verified'|'error'>('checking')
 const started=useRef(false)
 useEffect(()=>{
  if(started.current)return
  started.current=true
  async function check(){
   try{
    const token=new URLSearchParams(location.hash.slice(1)).get('access_token')
    if(!token||callbackType(location.hash,location.search)!=='signup')throw Error()
    const service=auth()
    const {data:{session},error}=await service.getSession()
    if(error||!await verifiedSignup(token,session,()=>service.getUser()))throw Error()
    setStatus('verified')
   }catch{setStatus('error')}
   finally{history.replaceState(history.state,'','/verified')}
  }
  void check()
 },[])
 if(status==='checking')return <Frame title="Verifying your email…"><p role="status">Checking your link with Staffline.</p></Frame>
 if(status==='error')return <Frame title="We couldn’t confirm this link" icon={<TriangleAlert/>}>
  <p>The link may have expired or already been used. Try signing in or request another verification email.</p>
  <a className="primary" href="/">Go to sign in</a><a className="auth-link" href="/signup?resend=1">Resend verification email</a>
 </Frame>
 return <Frame title="Email verified" icon={<CheckCircle2/>}>
  <p role="status">You can close this tab and return to the original Staffline tab. Or continue here to finish setting up your profile.</p>
  <a className="primary" href="/">Continue to Staffline</a>
 </Frame>
}

function Password({name,label,signup}:{name:string;label:string;signup:boolean}){
 const [shown,toggle]=useState(false)
 const action=(shown?'Hide ':'Show ')+label.toLowerCase()
 return <div className="field"><label htmlFor={name}>{label}</label>
  <div className="auth-password">
   <input name={name} id={name} type={shown?'text':'password'} autoComplete={signup?'new-password':'current-password'} required={signup} minLength={signup?8:undefined}/>
   <button type="button" aria-label={action} title={action} aria-pressed={shown} onClick={()=>toggle(!shown)}>{shown?<EyeOff size={19}/>:<Eye size={19}/>}</button>
  </div>
 </div>
}

export function Login({error='',signup=false}:{error?:string;signup?:boolean}){
 const [problem,setProblem]=useState(''),[busy,setBusy]=useState(false),[sent,setSent]=useState(''),[email,setEmail]=useState('')
 const [resend,setResend]=useState(false)
 const [seconds,setSeconds]=useState(0)
 useEffect(()=>{if(signup)setResend(new URLSearchParams(location.search).get('resend')==='1')},[signup])
 useEffect(()=>{
  if(!seconds)return
  const timer=setTimeout(()=>setSeconds(s=>s-1),1000)
  return ()=>clearTimeout(timer)
 },[seconds])
 useEffect(()=>{
  if(!sent)return
  const {data:{subscription}}=auth().onAuthStateChange((event,session)=>{
    if((event==='SIGNED_IN'||event==='INITIAL_SESSION')&&session?.user.email_confirmed_at&&session.user.email?.toLowerCase()===email.trim().toLowerCase())location.replace('/')
  })
  return ()=>subscription.unsubscribe()
 },[sent,email])
 async function sendAgain(){
  if(busy||seconds)return
  setProblem('');setBusy(true)
  try{
   const result=await auth().resend({type:'signup',email:email.trim(),options:{emailRedirectTo:location.origin}})
   if(result.error)throw result.error
   setSent('signup');setSeconds(60)
  }catch(e){setProblem((e as Error).message)}finally{setBusy(false)}
 }
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy)return
  if(resend)return sendAgain()
  const form=new FormData(e.currentTarget),address=email.trim(),password=String(form.get('password')||'')
  const link=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='link'
  setBusy(true);setProblem('')
  try{
   if(link){
    const result=await auth().signInWithOtp({email:address,options:{emailRedirectTo:location.origin,shouldCreateUser:false}})
    if(result.error)throw result.error
    setSent('link')
   }else{
    if(!password)throw Error('Enter your password or use an email sign-in link.')
    if(signup){
     const issue=signupProblem(password,String(form.get('confirmation')||''))
     if(issue)throw Error(issue)
    }
    const result=signup?await auth().signUp({email:address,password,options:{emailRedirectTo:location.origin}}):await auth().signInWithPassword({email:address,password})
    if(result.error)throw result.error
    if(result.data.session)location.replace('/')
    else{setSent('signup');setSeconds(60)}
   }
  }catch(e){setProblem((e as Error).message)}finally{setBusy(false)}
 }
 if(sent)return <Frame title="Check your inbox" icon={<MailCheck/>}>
  <p role="status">Look for a {sent==='signup'?'verification':'sign-in'} link at <strong>{email}</strong>. Open it to continue. Check your spam folder if it doesn’t arrive.</p>
  {problem&&<p role="alert">{problem}</p>}
  {sent==='signup'&&<button type="button" className="secondary" disabled={busy||seconds>0} onClick={sendAgain}>{seconds?'Resend in '+seconds+'s':'Resend verification email'}</button>}
  <a className="auth-link" href="/">Back to sign in</a>
 </Frame>
 const initial=error==='Sign in to view your schedule.'?'':error
 return <Frame title={resend?'Resend verification':signup?'Create your profile':'Welcome back'}>
  <p>{resend?'Enter the email you used to create your account.':signup?'Use the email your director added to Staff. You’ll confirm your contact details after verification.':'Sign in to see your shifts and manage availability.'}</p>
  <form onSubmit={submit} className="auth-form">
   <label className="field"><span>Staff email</span><input type="email" name="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={e=>setEmail(e.target.value)}/></label>
   {!resend&&<Password name="password" label="Password" signup={signup}/>}
   {signup&&!resend&&<><small>Use at least 8 characters.</small><Password name="confirmation" label="Confirm password" signup/></>}
   {(problem||initial)&&<p role="alert">{problem||initial}</p>}
   <button type="submit" className="primary" disabled={busy}>{busy?'Please wait…':resend?'Resend verification email':signup?'Create account':'Sign in'}</button>
   {!signup&&<button type="submit" className="secondary" disabled={busy} value="link">Email me a sign-in link</button>}
   {/email not confirmed/i.test(problem)&&<button className="auth-link" type="button" disabled={busy} onClick={sendAgain}>Resend verification email</button>}
  </form>
  <div className="auth-bottom">{signup?<a href="/">Back to sign in</a>:<>New to Staffline? <a href="/signup">Create your profile</a></>}</div>
  {initial&&<button type="button" className="auth-link" onClick={signOut}>Sign out and switch accounts</button>}
 </Frame>
}

export function subscribeCalendar(center:number,notify:()=>void,status:(up:boolean)=>void){
 auth()
 const db=client!
 const channel=db.channel('calendar-'+center+'-'+crypto.randomUUID())
  .on('postgres_changes',{event:'UPDATE',schema:'public',table:'staffline_calendar_updates',filter:'center_id=eq.'+center},notify)
  .subscribe(state=>status(state==='SUBSCRIBED'))
 return ()=>{void db.removeChannel(channel)}
}
