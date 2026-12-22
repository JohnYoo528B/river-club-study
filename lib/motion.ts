import type { View } from './game.ts'

// No names, card faces, room identifiers or private messages are retained here.
export function frame(t:View){
  return {
    deal:t.dealId??t.hand, hand:t.hand, step:t.step, button:t.button, turn:t.turn,
    board:t.board.length, second:t.second?.length??0, pot:t.pot,
    seats:t.seats.map(p=>({
      id:p.id, playing:p.playing, folded:p.folded, visible:p.cards.length===2,
      paid:p.paid, won:p.won>0
    }))
  }
}
export type Frame=ReturnType<typeof frame>
export type Cue =
  | {kind:'deal', order:number[]}
  | {kind:'join'|'fold'|'expose'|'pay'|'turn',id:number}
  | {kind:'board',row:0|1,from:number,to:number}
  | {kind:'finish',winners:number[]}
  | {kind:'vote'}

export function cues(prev:Frame|undefined,next:Frame,quiet=false):Cue[]{
  if(!prev||quiet||next.step<prev.step||next.step>prev.step+1)return []
  if(next.deal!==prev.deal){
    // A snapshot after missing a hand, or midway through a hand, is already complete.
    if(prev.turn||next.turn<=0||next.board||next.deal!==prev.deal+1||
       next.step!==prev.step+1||next.seats.some(s=>s.folded))return []
    const playing=next.seats.filter(s=>s.playing).map(s=>s.id)
    const first=playing.indexOf(next.button)+1
    if(!first||playing.length<2)return []
    return [{kind:'deal',order:[...playing.slice(first),...playing.slice(0,first)]}]
  }
  const out:Cue[]=[]
  for(const p of next.seats){
    const old=prev.seats.find(q=>q.id===p.id)
    if(!old){out.push({kind:'join',id:p.id});continue}
    if(!p.playing)continue
    if(p.visible&&!old.visible)out.push({kind:'expose',id:p.id})
    else if(p.folded&&!old.folded)out.push({kind:'fold',id:p.id})
    if(next.turn&&p.id===prev.turn&&p.paid>old.paid&&next.pot>prev.pot)
      out.push({kind:'pay',id:p.id})
  }
  if(next.board>prev.board)out.push({kind:'board',row:0,from:prev.board,to:next.board})
  // When a second board appears, the previously shared community cards stay still.
  const shared=prev.second||prev.board
  if(next.second>shared)out.push({kind:'board',row:1,from:shared,to:next.second})
  if(prev.turn!==next.turn||prev.board!==next.board){
    if(next.turn>0)out.push({kind:'turn',id:next.turn})
    else if(next.turn<0)out.push({kind:'vote'})
    else if(prev.turn)out.push({kind:'finish',winners:next.seats.filter(p=>p.won).map(p=>p.id)})
  }
  return out
}

// Preserve the clockwise two-pass deal. Durations are milliseconds.
export function dealTiming(players:number,index:number){
  const interval=Math.min(55,Math.round(354/(players*2-1)))
  return {delay:index*interval,flight:211,settle:91}
}
