"use client"
import {useEffect,useState} from 'react'
import {countdown} from '@/lib/countdown'

export function useCountdown(until:number,now:number){
  const [sample,show]=useState({until:0,now:0,seconds:0})
  useEffect(()=>{
    if(until<=now)return
    const start=performance.now()
    let timer:ReturnType<typeof setTimeout>
    function tick(){
      clearTimeout(timer)
      if(document.hidden)return
      const {seconds,wait}=countdown(until,now,performance.now()-start)
      show({until,now,seconds})
      if(wait)timer=setTimeout(tick,Math.ceil(wait)+2)
    }
    // The initial render already uses the current snapshot.
    if(!document.hidden)timer=setTimeout(tick,countdown(until,now).wait+2)
    document.addEventListener('visibilitychange',tick)
    return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',tick)}
  },[until,now])
  return sample.until===until&&sample.now===now?sample.seconds:countdown(until,now).seconds
}
