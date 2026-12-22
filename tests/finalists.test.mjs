import {apply,create,view,settle} from '../lib/game.ts'
const now=123456,key=n=>String(n).padStart(40,'0')
const cards=s=>s.split(' ').map(c=>({rank:'--23456789TJQKA'.indexOf(c[0]),suit:c[1]}))
function table(n=3){
  const t=create('TESTONLY',{type:'create',key:key(1),name:'一号房主',timedRounds:true},now)
  for(let i=2;i<=n;i++)apply(t,{type:'join',key:key(i),name:'玩家'+i,icon:i-1},now)
  apply(t,{type:'deal',key:key(1),step:t.step},now)
  t.board=cards('7d 4s 8c 9h 2h')
  t.street=3
  const hands=['Ad Ac','Kc Kh','Jc Td','Qs Js','3s 6d','5h Ah','4d 4h','6s 9d']
  t.seats.forEach((p,i)=>Object.assign(p,{chips:4900,paid:100,cards:cards(hands[i]),folded:i>=2,shown:i===2}))
  return t
}
const publicState=t=>view(t,key(1),now)
import {test} from 'node:test'
import assert from 'node:assert/strict'
test('finalists stay attached to the original winners after a kick and clear on the next deal',()=>{
  const t=table()
  t.seats[1].cards=cards('As Ah')
  apply(t,{type:'kick',op:key(12),key:key(1),id:2,handId:t.hand,during:true,kickSeq:0},now)
  settle(t,now)
  const v=publicState(t)
  assert.ok(!v.seats.some(p=>p.id===2))
  assert.deepEqual(v.finalists.map(p=>[p.id,p.seatNo,p.won]),[[1,1,150],[2,2,150]])
  assert.equal(v.finalists[1].name,'玩家2')
  assert.deepEqual(Object.keys(v.finalists[0]).sort(),['handName','id','name','seatNo','won'])
  apply(t,{type:'deal',key:key(1),step:t.step},now+10)
  assert.equal(t.finalists,undefined)
  assert.equal(publicState(t).finalists,undefined)
})
test('exposed folds never enter the result and uncalled chips stay separate',()=>{
  const t=table()
  t.seats[0].paid=300
  t.seats[0].chips-=200
  settle(t,now)
  const v=publicState(t)
  assert.equal(v.seats[2].shown,true)
  assert.deepEqual(v.finalists.map(p=>[p.seatNo,p.won]),[[1,300],[2,0]])
  assert.ok(v.finalists.every(p=>p.handName))
  assert.equal(v.seats[0].chips,5200)
})
test('two boards preserve both awards, one entry per player',()=>{
  const t=table()
  t.street=2;t.board.pop();t.deck=cards('Ks 5s 2h 6h')
  settle(t,now,true)
  const v=publicState(t)
  assert.deepEqual(v.finalists.map(p=>[p.seatNo,p.won,p.handName]),[[1,150,''],[2,150,'']])
  assert.equal(v.runResults.length,2)
})
test('last player standing does not have to reveal cards',()=>{
  const t=table()
  t.seats[0].folded=true
  settle(t,now)
  const v=publicState(t)
  assert.deepEqual(v.finalists,[{id:2,seatNo:2,name:'玩家2',won:300,handName:''}])
  assert.deepEqual(v.seats[1].cards,[])
})