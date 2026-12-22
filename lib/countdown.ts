// The room clock is authoritative. Repaint only when the displayed second changes.
export function countdown(until:number,serverTime:number,elapsed=0){
  const ms=Math.max(0,until-serverTime-Math.max(0,elapsed))
  const seconds=Math.ceil(ms/1000)
  return {seconds,wait:seconds?ms-(seconds-1)*1000:0}
}

export type Observation={
  v:number, received:number, server:number, now:number, until:number
}

// A command reply and a poll can describe the same revision. The clock in
// the older reply must never roll a visible countdown back.
export function observe(previous:Observation|undefined,v:number,received:number,
  state:{now:number,deadline:number,nextAt:number}):Observation|undefined{
  const {now:server}=state
  if(previous&&(v<previous.v||v===previous.v&&server<=previous.server))return
  const until=state.deadline||state.nextAt
  const continuous=previous&&until>0&&previous.until===until
  const now=continuous
    ?Math.max(server,previous.now+Math.max(0,received-previous.received))
    :server
  return {v,received,server,now,until}
}
