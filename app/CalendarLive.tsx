import {useEffect,useRef,useState} from 'react'
import {subscribeCalendar} from './session'
import {staleCalendar,type Snapshot} from './model'

type Props={snap:Snapshot;paused:boolean;reload:(current:()=>boolean)=>Promise<void>}
export function CalendarLive({snap,paused,reload}:Props){
 const feed=snap.data.calendar
 const [online,setOnline]=useState(false)
 const [failed,setFailed]=useState(false)
 const [waiting,setWaiting]=useState(false)
 const latest=useRef({paused,reload,snap})
 latest.current={paused,reload,snap}
 const wake=useRef<()=>void>(()=>{})
 useEffect(()=>{
  const center=snap.centerId
  if(!center||!feed)return
  let active=true,running=false,queued=false
  let delay:ReturnType<typeof setTimeout>
  async function fetchLatest(){
   if(!active||document.hidden)return
   if(latest.current.paused){setWaiting(true);return}
   if(running){queued=true;return}
   running=true
   const start=latest.current.snap
   const current=()=>active&&latest.current.snap===start&&!latest.current.paused
   try{
    await latest.current.reload(current)
    if(active){setFailed(false);setWaiting(latest.current.paused)}
   }catch{if(active)setFailed(true)}
   finally{running=false;if(queued){queued=false;signal()}}
  }
  function signal(){clearTimeout(delay);delay=setTimeout(fetchLatest,250)}
  wake.current=signal
  const stop=subscribeCalendar(center,signal,up=>{
   if(active){setOnline(up);if(up)signal()}
  })
  const timer=setInterval(()=>{if(!latest.current.paused)signal()},60000)
  document.addEventListener('visibilitychange',signal)
  window.addEventListener('online',signal)
  window.addEventListener('focus',signal)
  return ()=>{
   active=false;clearTimeout(delay);clearInterval(timer);stop();wake.current=()=>{}
   document.removeEventListener('visibilitychange',signal)
   window.removeEventListener('online',signal)
   window.removeEventListener('focus',signal)
  }
 },[snap.centerId,snap.actor.id,!!feed])
 useEffect(()=>{if(!paused&&waiting)wake.current()},[paused,waiting])
 if(!feed?.synced_at)return null
 const stamp=new Date(feed.synced_at).toLocaleString('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',second:'2-digit'})
 const status=failed?'Refresh failed · Retrying':staleCalendar(feed)?'Sync overdue':paused?'Updates paused while editing':online?'Live updates':'Checking every minute'
 return <small className="sync-status" role="status">{status} · Last synced {stamp} ET</small>
}
