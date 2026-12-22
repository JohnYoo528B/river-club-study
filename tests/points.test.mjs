import {test} from 'node:test'
import assert from 'node:assert/strict'
import {create,apply,tick,view} from '../lib/game.ts'
import {ordinary} from './ordinary.mjs'
const now=100000, key=i=>String(i).padStart(40,'0')
function setup(){
 const t=create('TESTONLY',{type:'create',name:'甲',key:key(1),timedRounds:true},now)
 send(t,2,'join',{name:'乙'});send(t,1,'deal');ordinary(t)
 return t
}
function send(t,i,type,extra={}){return apply(t,{type,key:key(i),step:t.step,...extra},now)}
test('voluntary reveal is seat-specific, opt-in, never moves the deadline, never persists',()=>{
 const t=setup()
 assert.throws(()=>send(t,1,'show'))
 send(t,1,'fold')
 const deadline=t.nextAt,step=t.step
 assert.equal(view(t,key(2),now).seats[0].cards.length,0)
 send(t,1,'show')
 assert.equal(view(t,key(2),now).seats[0].cards.length,2)
 assert.equal(view(t,key(1),now).seats[1].cards.length,0)
 assert.equal(t.nextAt,deadline)
 tick(t,deadline)
 assert.throws(()=>send(t,1,'show',{step}))
 assert.equal(view(t,key(2),now).seats[0].cards.length,0)
})
test('voluntary refill, no approval, no double credit, cancellation and between-hand credit',()=>{
 const t=setup()
 const a={op:key(8),amount:1250,handId:1,during:true,refillSeq:0}
 for(const amount of [0,-1,12.5,31,5001])assert.throws(()=>send(t,2,'selfRefill',{...a,amount}))
 send(t,2,'selfRefill',a)
 assert.equal(t.seats[1].chips,4950)
 assert.equal(send(t,2,'selfRefill',a),false)
 assert.throws(()=>send(t,1,'approve',{id:2,op:key(10)}))
 send(t,2,'cancelRefill',{...a,op:key(9),refillSeq:1})
 assert.equal(view(t,key(2),now).queuedRefill,0)
 send(t,2,'selfRefill',{...a,op:key(10),refillSeq:2})
 send(t,1,'fold')
 assert.equal(t.seats[1].chips,6275)
 send(t,2,'selfRefill',{...a,amount:50,during:false,op:key(11),refillSeq:3})
 assert.equal(t.seats[1].chips,6325)
 assert.deepEqual(view(t,key(1),now).scores.map(p=>p.delta),[-25,25])
 send(t,2,'leave')
 assert.equal(view(t,key(1),now).scores.reduce((s,p)=>s+p.delta,0),0)
})
test('increments use real denominations',()=>{
 for(const n of [1,4,5,6,19,20,21,45,49,99])assert.throws(()=>send(setup(),1,'raise',{amount:50+n}))
 for(const n of [50,55,60,70,80,90,100,150,500,1000,2000]){
  const t=setup();send(t,1,'raise',{amount:50+n});assert.equal(t.target,50+n)
 }
})
test('a lost response can never place a second bet',()=>{
 const t=setup(),a={amount:500,step:t.step,op:key(10)}
 send(t,1,'raise',a)
 assert.equal(send(t,1,'raise',a),false)
 assert.equal(t.seats[0].paid,500)
 assert.deepEqual(view(t,key(1),now).scores.map(p=>p.delta),[0,0])
})
