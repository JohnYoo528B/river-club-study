import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,create,view,settle,tick} from '../lib/game.ts'
const now=123456,key=n=>String(n).padStart(40,'0')
const cards=s=>s.split(' ').map(c=>({rank:'--23456789TJQKA'.indexOf(c[0]),suit:c[1]}))
let id=100
function send(t,type,extra={},i=t.turn,time=now){
 return apply(t,{type,key:key(i),op:key(++id),step:t.step,handId:t.hand,during:!!t.turn,
   refillSeq:t.seats.find(p=>p.id===i)?.refillSeq??0,...extra},time)
}
function table(n=3,stacks=[]){
 const t=create('TESTONLY',{type:'create',key:key(1),name:'p1',timedRounds:true},now)
 for(let i=2;i<=n;i++)send(t,'join',{name:'p'+i},i)
 stacks.forEach((chips,i)=>{if(chips!==null)t.seats[i].chips=chips})
 send(t,'deal',{},1)
 return t
}
const v=(t,i=t.turn)=>view(t,key(i),now)
const raise=(t,amount)=>send(t,'raise',{amount})
const sum=t=>t.seats.reduce((n,p)=>n+p.chips,0)
test('minimum is the last full increment, 5 is a step, streets reset to 50',()=>{
 const t=table()
 assert.equal(v(t).legal.min,100)
 for(const n of [55,95,99,101])assert.throws(()=>raise(t,n))
 raise(t,150)
 assert.equal(v(t).legal.min,250)
 assert.throws(()=>raise(t,245))
 raise(t,250);assert.equal(v(t).legal.min,350)
 raise(t,355);assert.equal(v(t).legal.min,460)
 send(t,'call');send(t,'call')
 assert.equal(t.target,0);assert.equal(v(t).legal.min,50)
 assert.throws(()=>raise(t,45))
 raise(t,75);assert.equal(v(t).legal.min,150)
})
test('short shove never changes the full increment, unacted seats can raise, acted seats cannot',()=>{
 const t=table(3,[5000,175,5000])
 raise(t,150)
 assert.equal(v(t).legal.shortOnly,true)
 assert.throws(()=>raise(t,170));raise(t,175)
 assert.equal(v(t).legal.min,275)
 send(t,'call')
 assert.equal(t.turn,1);assert.equal(v(t).legal.locked,true)
 assert.throws(()=>raise(t,275));send(t,'call')
 assert.equal(t.street,1)
})
test('multiple short all-ins totaling a full raise reopen action only for players facing it',()=>{
 const t=table(5,[250,5000,5000,5000,185])
 raise(t,150);raise(t,185);raise(t,250)
 send(t,'call');send(t,'call')
 assert.equal(t.turn,4);assert.equal(v(t).legal.canRaise,true)
 assert.equal(v(t).legal.min,350)
 raise(t,350)
})
test('7-2 offsuit awarded for folds, even same color suits; 0-paid folders count and spectators never pay',()=>{
 const t=table(4)
 t.seats[3].cards=cards('2h 7d')
 send(t,'join',{name:'extra'},5)
 assert.equal(v(t,1).seats[3].cards.length,0)
 raise(t,150)
 send(t,'fold');send(t,'fold');send(t,'fold')
 assert.equal(t.total,125)
 assert.deepEqual(t.sevenTwo,{winner:4,count:3,total:150})
 assert.deepEqual(t.seats.map(p=>p.chips),[4950,4925,4900,5225,5000])
 assert.deepEqual(v(t,1).seats[3].cards,cards('2h 7d'))
 assert.equal(v(t,1).seats[1].cards.length,0)
 assert.equal(sum(t),25000)
 assert.throws(()=>send(t,'show',{},4))
 assert.equal(t.nextAt,now+15000)
 tick(t,t.nextAt)
 assert.equal(t.sevenTwo,undefined)
 assert.equal(v(t,1).seats[3].cards.length,0)
})
function negative(){
 const t=table(3,[5000,5000,5000])
 // P1 loses the all-in to P2. P3 folds. Both opponents owe 50.
 t.seats[0].cards=cards('Ac Kd');t.seats[1].cards=cards('7h 2s');t.seats[2].cards=cards('Qs Jd')
 raise(t,5000);send(t,'call');send(t,'fold')
 assert.ok(t.vote)
 t.board=cards('7c 2d 9s 4h 8d');t.street=3
 send(t,'runVote',{twice:false},1)
 return t
}
test('7-2 showdown winner collects full 50 including from player at zero; personal pause does not hold others',()=>{
 const t=negative()
 assert.equal(t.total,10050)
 assert.deepEqual(t.seats.map(p=>p.chips),[-50,10150,4900])
 assert.equal(v(t,1).scores.reduce((n,r)=>n+r.delta,0),0)
 assert.equal(t.nextAt,now+15000);assert.equal(v(t,2).starter,2)
 assert.throws(()=>send(t,'reset',{},1))
 assert.throws(()=>send(t,'selfRefill',{amount:50},1))
 assert.equal(tick(t,t.nextAt),true)
 assert.equal(t.hand,2)
 assert.deepEqual([t.button,t.sb,t.bb],[2,2,3])
 assert.deepEqual(t.seats.map(p=>p.cards.length),[0,2,2])
 assert.equal(v(t,1).legal,null)
 const before=[t.step,t.turn,t.deadline,t.nextAt,t.target]
 send(t,'selfRefill',{amount:500},1,now+15001)
 assert.equal(t.seats[0].chips,450);assert.equal(t.seats[0].cards.length,0)
 assert.deepEqual([t.step,t.turn,t.deadline,t.nextAt,t.target],before)
 assert.equal(v(t,1).scores[0].delta,-5050)
 send(t,'fold',{},t.turn,now+15002)
 send(t,'deal',{},t.button,now+15004)
 assert.equal(t.seats[0].cards.length,2)
})
test('negative host may settle and leave during the next hand without changing the deck, pot or turn',()=>{
 const t=negative()
 send(t,'deal',{},2)
 const before=JSON.stringify([t.deck,t.board,t.step,t.deadline,t.turn,v(t).pot])
 send(t,'settleExit',{},1)
 assert.equal(t.host,2)
 assert.equal(JSON.stringify([t.deck,t.board,t.step,t.deadline,t.turn,v(t).pot]),before)
 assert.equal(t.departed[0].stack,-50);assert.equal(t.departed[0].delta,-5050)
 assert.equal(v(t).scores.reduce((n,p)=>n+p.delta,0),0)
 assert.throws(()=>send(t,'settleExit',{},2))
})
test('no reward for suited 7-2, different ranks, ties or separate side-pot winners',()=>{
 for(const hand of ['7s 2s','7h 3s','2h 8s']){
  const t=table(2);t.seats[1].cards=cards(hand);send(t,'fold')
  assert.equal(t.sevenTwo,undefined);assert.equal(v(t,1).seats[1].cards.length,0)
 }
 for(const tie of [true,false]){
  const t=table(3)
  t.seats.forEach((p,i)=>{p.chips=0;p.paid=[100,200,200][i];p.cards=cards(['2d 7c','Ac Ad','Kc Kd'][i])})
  t.board=cards(tie?'Th Jh Qh Kh Ah':'2c 7d 4h 8s 9c');t.street=3
  settle(t,now)
  assert.equal(t.sevenTwo,undefined);assert.equal(sum(t),500)
 }
})
test('run twice pays once for a sweep and never for a split',()=>{
 for(const sweep of [true,false]){
  const t=table(2);t.seats[0].cards=cards('2d 7c');t.seats[1].cards=cards('Ac Ad')
  raise(t,5000);send(t,'call')
  t.board=cards('7d 4s 8c 9h');t.street=2
  t.deck=cards((sweep?'7h':'Ks')+' 5s 2h 6s')
  send(t,'runVote',{twice:true},1);send(t,'runVote',{twice:true},2)
  assert.equal(t.sevenTwo?.total??0,sweep?50:0)
  assert.deepEqual(t.seats.map(p=>p.chips),sweep?[10050,-50]:[5000,5000])
  assert.equal(t.nextAt,sweep?0:now+15000)
 }
})
test('in-progress legacy hand retains +5 and no reward; next hand gets new rules',()=>{
 const t=table();delete t.standardRaises;t.seats[0].cards=cards('7s 2c')
 assert.equal(v(t).legal.min,55);raise(t,55)
 send(t,'fold');send(t,'fold')
 assert.equal(t.sevenTwo,undefined)
 send(t,'deal',{},1)
 assert.equal(v(t).legal.min,100)
})
