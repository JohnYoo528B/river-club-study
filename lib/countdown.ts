// The room clock is authoritative. Repaint only when the displayed second changes.
export function countdown(until:number,serverTime:number,elapsed=0){
  const ms=Math.max(0,until-serverTime-Math.max(0,elapsed))
  const seconds=Math.ceil(ms/1000)
  return {seconds,wait:seconds?ms-(seconds-1)*1000:0}
}
