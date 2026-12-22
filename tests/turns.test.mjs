import {test} from 'node:test'
import assert from 'node:assert/strict'
import {create,apply,view,tick} from '../lib/game.ts'
const key=n=>String(n).padStart(40,'0'), now=100000
let op=100
function act(t,id,type,options={}){
  return apply(t,{type,key:key(id),step:t.step,handId:t.hand,op:key(++op),...options},now)
}
function room(n){
  const t=create('TESTONLY',{key:key(1),name:'P1',timedRounds:true},now)
  for(let i=2;i<=n;i++)act(t,i,'join',{name:'P'+i})
  act(t,1,'deal')
  return t
}
const get=(t,i=1)=>view(t,key(i),now)
test('every viewer sees the same next pending player, including big blind option, no wrap to current actor',()=>{
 for(let n=2;n<=8;n++){
  const t=room(n)
  while(t.turn){
   const turn=t.turn,street=t.street,next=get(t).nextTurn
   for(const p of t.seats)assert.equal(get(t,p.id).nextTurn,next)
   assert.notEqual(next,turn)
   act(t,turn,'call')
   assert.equal(next,t.street===street?t.turn:0)
  }
  assert.equal(get(t).nextTurn,0)
 }
})
test('next updates after a raise and excludes a fold, a short stack and a newly joined observer',()=>{
 const t=room(4)
 act(t,4,'fold');act(t,1,'call');act(t,2,'call')
 assert.equal(get(t).nextTurn,0)
 act(t,3,'raise',{amount:150})
 assert.deepEqual([t.turn,get(t).nextTurn],[1,2])
 act(t,5,'join',{name:'late'})
 act(t,1,'raise',{amount:5000})
 assert.deepEqual([t.turn,get(t).nextTurn],[2,3])
 act(t,2,'fold')
 assert.equal(get(t).nextTurn,0)
 act(t,3,'call')
 assert.ok(t.vote);assert.equal(get(t).nextTurn,0)
})
test('only the folding player may opt in; action, balances, turn, timer and all other cards are untouched',()=>{
 const t=room(4)
 act(t,4,'fold')
 act(t,5,'join',{name:'observer'})
 const shown=()=>get(t,2).seats[3].cards
 assert.deepEqual(shown(),[])
 assert.throws(()=>act(t,1,'showFold',{id:4}))
 assert.throws(()=>act(t,1,'showFold'))
 assert.throws(()=>act(t,5,'showFold'))
 assert.throws(()=>act(t,4,'showFold',{id:2}))
 assert.throws(()=>act(t,4,'showFold',{handId:t.hand+1}))
 assert.throws(()=>act(t,4,'showFold',{step:t.step-1}))
 assert.throws(()=>act(t,4,'show'))
 assert.deepEqual(shown(),[])
 const core=()=>JSON.stringify([t.step,t.turn,t.target,t.deadline,t.deck,t.board,t.nextAt,get(t).nextTurn,get(t).pot,get(t).legal,get(t).scores])
 const before=core()
 const req={op:key(99),handId:t.hand,step:t.step}
 act(t,4,'showFold',req)
 assert.equal(act(t,4,'showFold',req),false)
 assert.throws(()=>act(t,4,'showFold'))
 assert.equal(core(),before)
 for(const p of t.seats){
   const s=get(t,p.id).seats
   assert.deepEqual(s[3].cards,t.seats[3].cards)
   assert.ok(s[3].shown&&s[3].folded)
   assert.equal(s.filter(q=>q.id!==p.id&&q.id!==4).flatMap(q=>q.cards).length,0)
 }
 act(t,1,'call');act(t,2,'call');act(t,3,'call')
 assert.equal(t.street,1)
 assert.equal(shown().length,2)
 while(t.turn)act(t,t.turn,'fold')
 assert.equal(shown().length,2)
 assert.equal(t.seats[3].won,0)
 tick(t,t.nextAt)
 assert.equal(shown().length,0)
 assert.equal(act(t,4,'showFold',req),false)
 assert.throws(()=>act(t,4,'showFold',{...req,op:key(98)}))
 assert.equal(shown().length,0)
})
test('voluntary fold reveal during run-it-twice vote never publishes all-in players or resets the vote',()=>{
 const t=room(3)
 act(t,1,'raise',{amount:5000});act(t,2,'call');act(t,3,'fold')
 const deadline=t.deadline
 act(t,3,'showFold')
 assert.equal(t.deadline,deadline)
 assert.equal(get(t,1).seats[2].cards.length,2)
 assert.equal(get(t,3).seats[0].cards.length,0)
 act(t,1,'runVote',{twice:true});act(t,2,'runVote',{twice:true})
 assert.ok(t.second);assert.equal(t.seats[2].won,0)
})