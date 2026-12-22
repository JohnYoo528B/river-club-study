// A deterministic, in-memory comparison against an independent contribution ledger.
// Fixture cards and balances are supplied only to this test, never to a running room.
import assert from 'node:assert/strict'
import {create,apply,view,tick} from '../lib/game.ts'
import {evaluate7,cmpScore} from '../lib/evaluator.mjs'

const iterations=Number(process.argv[2]||2500)
assert.ok(Number.isInteger(iterations)&&iterations>0&&iterations<=50000)
const key=i=>i.toString(16).padStart(40,'0')
const sum=values=>values.reduce((n,x)=>n+x,0)
const start=1726000000000
const stats={hands:0,side:0,refunds:0,split:0,twice:0,bonus:0,timeouts:0,actions:0}
function randomInt(seed){
  let state=seed>>>0
  return limit=>{
    state=(Math.imul(1664525,state)+1013904223)>>>0
    return Math.floor(state/4294967296*limit)
  }
}
function verify(t,stacks,shared){
  const live=t.seats.filter(p=>!p.folded)
  const boards=t.second?[t.board,t.second]:[t.board]
  const all=[...t.seats.flatMap(p=>p.cards),...t.board,...(t.second?.slice(shared)??[])]
  assert.equal(new Set(all.map(c=>c.suit+c.rank)).size,all.length)
  if(t.second){
    assert.deepEqual(t.board.slice(0,shared),t.second.slice(0,shared))
    stats.twice++
  }
  const order=p=>(p.seatNo-t.buttonSeat+7)%8
  const scores=boards.map(board=>new Map(live.map(p=>[p,live.length===1?[0]:evaluate7([...p.cards,...board]).score])))
  const wins=new Map(t.seats.map(p=>[p,0]))
  const refunds=new Map(t.seats.map(p=>[p,0]))
  const victors=new Set()
  // Stack unit tokens in columns. Adjacent rows with the same contributors
  // form one divisible pot. A one-token-wide row belongs to its contributor.
  const rows=[]
  let paid=0
  for(let unit=1;;unit++){
    const group=t.seats.filter(p=>p.paid>=unit)
    if(!group.length)break
    if(group.length===1){
      const p=group[0]
      refunds.set(p,refunds.get(p)+1)
    }else{
      if(rows.at(-1)?.width!==group.length)
        rows.push({width:group.length,total:0,players:group.filter(p=>!p.folded)})
      rows.at(-1).total+=group.length
      paid+=group.length
    }
  }
  assert.equal(t.total,paid)
  if(rows.length>1)stats.side++
  if([...refunds.values()].some(Boolean))stats.refunds++
  for(const pot of rows){
    const parts=boards.length===1?[pot.total]:[Math.ceil(pot.total/2),Math.floor(pot.total/2)]
    for(const [i,part] of parts.entries()){
      const ranked=pot.players.slice().sort((p,q)=>cmpScore(scores[i].get(q),scores[i].get(p))||order(p)-order(q))
      assert.ok(ranked.length)
      const best=ranked.filter(p=>!cmpScore(scores[i].get(p),scores[i].get(ranked[0])))
      best.forEach(p=>victors.add(p))
      // Give out one unit at a time, clockwise from the button.
      for(let chip=0;chip<part;chip++){
        const p=best[chip%best.length]
        wins.set(p,wins.get(p)+1)
      }
    }
  }
  if(victors.size>1)stats.split++
  const winner=victors.size===1?[...victors][0]:null
  const bonus=winner&&winner.cards.map(c=>c.rank).sort((a,b)=>a-b).join('-')==='2-7'
    &&winner.cards[0].suit!==winner.cards[1].suit
  assert.equal(t.sevenTwo?.winner,bonus?winner.id:undefined)
  if(bonus)stats.bonus++
  for(const [i,p] of t.seats.entries()){
    const gain=bonus?(p===winner?50*(stacks.length-1):-50):0
    assert.equal(p.won,wins.get(p))
    assert.equal(p.chips,stacks[i]-p.paid+refunds.get(p)+wins.get(p)+gain)
  }
  assert.equal(sum(t.seats.map(p=>p.chips)),sum(stacks))
  assert.equal(sum(view(t,key(1),start).scores.map(p=>p.delta)),0)
}
function example(seed){
  const pick=randomInt(Math.imul(seed,99991))
  const count=2+seed%7
  let now=start
  const t=create('TESTONLY',{type:'create',key:key(1),name:'p1',timedRounds:true},now)
  for(let i=2;i<=count;i++)apply(t,{type:'join',key:key(i),name:'p'+i},now)
  t.buttonSeat=pick(count)+1
  const stacks=t.seats.map((p,i)=>{
    const n=pick(3)===0?[1,2,4,5,24,25,29,49,50,51,74,75,99,100][pick(14)]:1+pick(450)
    p.chips=n;p.returned=5000-n
    return n
  })
  apply(t,{type:'deal',key:key(1),step:0},now)
  assert.equal(t.board.length,0)
  const fixture=[]
  for(const suit of 'shdc')for(let rank=2;rank<=14;rank++)fixture.push({suit,rank})
  for(let i=fixture.length-1;i>0;i--){
    const j=pick(i+1)
    ;[fixture[i],fixture[j]]=[fixture[j],fixture[i]]
  }
  t.seats.forEach(p=>p.cards=fixture.splice(-2))
  t.deck=fixture
  let shared=0,steps=0
  while(t.turn){
    assert.ok(++steps<180)
    now+=10
    stats.actions++
    if(t.vote){
      shared=t.board.length
      const id=t.vote.ids.find(id=>!t.vote.yes.includes(id))
      apply(t,{type:'runVote',key:key(id),step:t.step,twice:pick(5)!==0},now)
      continue
    }
    const v=view(t,key(t.turn),now)
    const l=v.legal
    const chance=pick(100)
    if(chance<2){
      now=t.deadline
      assert.equal(tick(t,now),true)
      stats.timeouts++
      continue
    }
    const req={key:key(t.turn),dealId:v.dealId,step:t.step,type:chance<16?'fold':'call'}
    if(l.canRaise&&chance>58){
      req.type='raise'
      req.amount=chance>=79?l.max:chance>69?l.min:l.min+5*pick(1+Math.floor((l.max-l.min)/5))
    }
    apply(t,req,now)
  }
  verify(t,stacks,shared)
  stats.hands++
}
for(let i=1;i<=iterations;i++){
  try{example(i)}catch(err){console.error('Failed fixture',i);throw err}
}
console.log(JSON.stringify(stats))
