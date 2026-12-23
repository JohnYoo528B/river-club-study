import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,create,view} from '../lib/game.ts'
import {amountControls,readAmount} from '../lib/wager.ts'

const key=i=>String(i).padStart(40,'0')
const now=50000
let op=100
function act(t,type,amount,id=t.turn){
  return apply(t,{type,key:key(id),step:t.step,op:key(++op),name:'p'+id,dealId:t.dealId,amount},now)
}
function table(n=3,stacks=[]){
  const t=create('TESTONLY',{type:'create',key:key(1),name:'p1'},now)
  for(let i=2;i<=n;i++)act(t,'join',undefined,i)
  stacks.forEach((chips,i)=>t.seats[i].chips=chips)
  act(t,'deal',undefined,1)
  return t
}
const legal=t=>view(t,key(t.turn),now).legal

test('50 to 150, then a call, leaves a minimum of 250 regardless of pot size',()=>{
  const t=table()
  act(t,'raise',150)
  assert.equal(legal(t).call,125)
  act(t,'call')
  assert.equal(t.turn,t.bb)
  assert.equal(legal(t).call,100)
  assert.equal(legal(t).full,250)
  assert.equal(legal(t).min,250)
  assert.equal(legal(t).min-t.seats[2].bet,200)
  assert.equal(view(t,key(3),now).pot,350)
  assert.throws(()=>act(t,'raise',245))
  assert.equal(t.target,150)
  act(t,'raise',250)
  assert.equal(t.seats[2].chips,4750)
  assert.equal(legal(t).min,350)
})
test('50 to 100 on the flop permits 150 after a call, independent of prior investments',()=>{
  const t=table(4)
  for(let i=0;i<4;i++)act(t,'call')
  assert.equal(t.street,1)
  assert.equal(legal(t).min,50)
  act(t,'raise',50)
  act(t,'raise',100)
  act(t,'call')
  assert.equal(legal(t).min,150)
  assert.equal(legal(t).call,100)
  act(t,'raise',150)
  assert.equal(legal(t).min,200)
  assert.equal(legal(t).call,100)
})
test('a short raise exposes the real full minimum and permits only an all-in',()=>{
  const t=table(3,[5000,177,5000])
  act(t,'raise',150)
  assert.equal(legal(t).full,250)
  assert.equal(legal(t).min,177)
  assert.equal(legal(t).shortOnly,true)
  act(t,'raise',177)
  assert.equal(legal(t).full,277)
  act(t,'call')
  assert.equal(legal(t).locked,true)
  assert.equal(legal(t).call,27)
})
test('a short call spends only the remaining amount and cannot raise',()=>{
  const t=table(3,[5000,97,5000])
  act(t,'raise',150)
  assert.equal(legal(t).call,72)
  assert.equal(legal(t).canRaise,false)
  act(t,'call')
  assert.equal(t.seats[1].bet,97)
  assert.equal(t.seats[1].chips,0)
  assert.equal(legal(t).min,250)
})
test('five-unit stepping uses the adjacent legal tick after manual input and on an odd all-in',()=>{
  const a=amountControls({min:250,max:267,allIn:true})
  assert.deepEqual(Array.from({length:a.steps+1},(_,i)=>a.at(i)),[250,255,260,265,267])
  assert.equal(a.shift(258,-1),255)
  assert.equal(a.shift(258,1),260)
  assert.equal(a.shift(267,-1),265)
  assert.equal(a.shift(265,1),267)
  assert.equal(a.shift(0,1),250)
  assert.equal(a.valid(266),false)
  assert.equal(a.valid(267),true)
  assert.equal(a.fraction(235),null)
  assert.equal(a.fraction(267),null)
  assert.equal(a.fraction(257.5),255)
})
test('the slider and its validation agree on every selectable amount',()=>{
  for(const min of [50,100,152,255])for(const max of [min,min+1,min+15,999,5000]){
    const a=amountControls({min,max,allIn:true})
    for(let j=0;j<=a.steps;j++){
      const n=a.at(j)
      assert.ok(a.valid(n))
      assert.equal(a.index(n),j)
      if(j>0)assert.equal(a.shift(n,-1),a.at(j-1))
      if(j<a.steps)assert.equal(a.shift(n,1),a.at(j+1))
    }
    assert.ok(!a.valid(max+1)&&!a.valid(min-1))
  }
})
test('input normalizes common pasted integers and rejects ambiguous fractions or signs',()=>{
  for(const [v,n] of [['',''],[' 250 ','250'],['１２５','125'],['１，５００','1500'],['0005','5'],['0','0']])assert.equal(readAmount(v),n)
  for(const s of ['-2','12,34','1e5','+10','20.5','250 500','1234567890123'])assert.equal(readAmount(s),null)
})
