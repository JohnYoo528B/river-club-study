// In-memory reliability check. Does not contact a server, store cards or create rooms in a database.
import {strict as assert} from 'node:assert'
import {apply,create,tick,view} from '../lib/game.ts'

const seconds=Number(process.argv[2]||0)
if(!Number.isFinite(seconds)||seconds<0||seconds>36000)throw Error('Expected a duration in seconds, 0–36000')
const start=Date.now(),until=start+seconds*1000
const key=n=>n.toString(16).padStart(40,'0')
let clock=start,seq=100,seats=2,t,rounds=0,checks=0,updates=0,retries=0,manual=0,automatic=0,timeout=0,twice=0
function action(who,type,extra={}){
  const req={type,step:t.step,op:key(++seq),key:key(who),handId:t.hand,dealId:t.dealId??t.hand,during:!!t.turn,...extra}
  assert.equal(apply(t,req,clock),true)
  updates++
  if(type!=='join'&&seq%4===0){
    const before=JSON.stringify(t)
    assert.equal(apply(t,req,clock),false)
    assert.equal(JSON.stringify(t),before)
    retries++
  }
}
function check(){
  const ids=t.seats.map(p=>p.id)
  assert.equal(new Set(t.seats.map(p=>p.seatNo)).size,seats)
  assert.ok(t.lines.length<=100)
  assert.equal(t.seats.reduce((n,p)=>n+p.chips+(t.turn?p.paid:0),0),5000*seats)
  const cards=[...t.deck,...t.board,...t.seats.flatMap(p=>p.cards)]
  assert.equal(new Set(cards.map(c=>c.suit+c.rank)).size,cards.length)
  if(!t.turn){
    assert.equal(t.finalists.reduce((n,p)=>n+p.won,0),t.total)
    assert.ok(t.finalists.every(p=>!t.seats.find(s=>s.id===p.id).folded))
  }
  for(const i of ids){
    const state=view(t,key(i),clock)
    assert.ok(!('deck' in state))
    assert.equal(Boolean(state.legal),t.turn===i)
    for(const p of state.seats){
      assert.ok(!('key' in p))
      assert.equal(p.cards.length,(p.id===i||p.shown)&&p.playing?2:0)
    }
    assert.equal(state.scores.reduce((n,s)=>n+s.delta,0),0)
    checks++
  }
}
function step(){
  clock+=850
  if(!t||(!t.turn&&(t.hand>=18||t.seats.some(p=>p.chips<=0)))){
    seats=[2,3,6,8][rounds++%4]
    t=create('TESTONLY',{type:'create',key:key(1),name:'p1',timedRounds:true},clock)
    for(let i=2;i<=seats;i++)action(i,'join',{name:'p'+i})
  }
  for(let i=1;i<=seats;i++)apply(t,{type:'poll',key:key(i)},clock)
  if(!t.turn){
    const old=t.dealId??0
    if(t.nextAt&&updates%3===0){
      assert.equal(tick(t,t.nextAt-1),false)
      clock=t.nextAt
      assert.equal(tick(t,clock),true)
      assert.equal(tick(t,clock),false)
      automatic++
    }else{
      action(view(t,key(1),clock).starter,'deal')
      manual++
    }
    assert.equal(t.dealId,old+1)
  }else if(t.vote){
    const who=t.vote.ids.find(id=>!t.vote.yes.includes(id))
    action(who,'runVote',{twice:true})
    if(t.second)twice++
  }else if((updates+timeout)%97===0){
    clock=t.deadline
    assert.equal(tick(t,clock),true)
    timeout++
  }else{
    const id=t.turn,legal=view(t,key(id),clock).legal
    if(legal.canRaise&&seats===2&&t.hand%6===0)action(id,'raise',{amount:legal.max})
    else if(legal.canRaise&&seq%11===0)action(id,'raise',{amount:legal.min})
    else if(seq%7===0&&t.hand%6!==0){
      action(id,'fold')
      if(t.turn&&seq%2===0)action(id,'showFold')
    }else action(id,'call')
  }
  // Reconstitute the JSON snapshot on every beat, like a storage read.
  t=JSON.parse(JSON.stringify(t))
  check()
}
function report(done){
  console.log(JSON.stringify({done,started:new Date(start).toISOString(),elapsed:Math.round((Date.now()-start)/1000),rounds,checks,updates,retries,manual,automatic,timeout,twice,rssMiB:Math.round(process.memoryUsage.rss()/1048576)}))
}
if(!seconds){
  for(let n=0;n<2000;n++)step()
  report(true)
}else{
  step()
  report(false)
  let last=start
  const timer=setInterval(()=>{
    if(Date.now()>=until){clearInterval(timer);report(true);return}
    step()
    if(Date.now()-last>60000){last=Date.now();report(false)}
  },850)
}
