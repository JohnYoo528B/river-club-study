import {test} from 'node:test'
import assert from 'node:assert/strict'
import {apply,create,view} from '../lib/game.ts'

const key=n=>String(n).padStart(40,'0')
const now=123456
function start(){
  const t=create('TESTONLY',{type:'create',key:key(1),name:'a',timedRounds:true},now)
  apply(t,{type:'join',key:key(2),name:'b'},now)
  apply(t,{type:'deal',key:key(1),step:0,op:key(11),dealId:0},now)
  return t
}
test('late hand-specific actions are refused after a reset even when the hand number matches',()=>{
  const t=start()
  const {dealId,hand}=view(t,key(1),now)
  apply(t,{type:'fold',key:key(1),step:t.step},now)
  t.seats[1].chips+=t.seats[0].chips
  t.seats[0].chips=0
  apply(t,{type:'reset',key:key(1),step:t.step,dealId},now)
  assert.equal(t.hand,hand)
  assert.equal(t.dealId,dealId+1)
  const before=structuredClone(t)
  for(const type of ['leave','show','showFold','kick','selfReturn','selfRefill','settleExit','schedule','call','reset']){
    assert.throws(()=>apply(t,{type,dealId,handId:hand,key:key(1),step:t.step,op:key(30)},now+200),/进入下一手/)
    assert.deepEqual(t,before)
  }
})
test('retries of an accepted deal and delayed chat remain harmless',()=>{
  const t=start()
  assert.equal(apply(t,{type:'deal',key:key(1),step:0,op:key(11),dealId:0},now),false)
  const req={type:'chat',key:key(2),op:key(12),body:'good',mid:'abc',dealId:0}
  assert.equal(apply(t,req,now),true)
  assert.equal(apply(t,req,now+2000),false)
  assert.equal(t.lines.filter(x=>x.body==='good').length,1)
})
