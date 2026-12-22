import {test} from 'node:test'
import assert from 'node:assert/strict'
import {countdown,observe} from '../lib/countdown.ts'
test('room deadlines update exactly at second boundaries without restarting',()=>{
  assert.deepEqual(countdown(70000,10000),{seconds:60,wait:1000})
  assert.deepEqual(countdown(70000,10000,999),{seconds:60,wait:1})
  assert.deepEqual(countdown(70000,10000,1000),{seconds:59,wait:1000})
  assert.deepEqual(countdown(70000,23555,31444),{seconds:16,wait:1})
  assert.deepEqual(countdown(70000,55000,-1),{seconds:15,wait:1000})
})
test('hidden tabs skip elapsed ticks, and idle tables have no scheduled renders',()=>{
  for(const elapsed of [15000,21095,6e7])
    assert.deepEqual(countdown(25000,10000,elapsed),{seconds:0,wait:0})
  assert.deepEqual(countdown(0,1726370015000),{seconds:0,wait:0})
})
test('a delayed command cannot replay an older clock or supersede a newer poll',()=>{
  const turn=now=>({now,deadline:70000,nextAt:0})
  const a=observe(undefined,8,120,turn(15300))
  assert.equal(countdown(a.until,a.now).seconds,55)
  assert.equal(observe(a,8,460,turn(10300)),undefined)
  assert.equal(observe(a,7,470,turn(16000)),undefined)
  assert.equal(observe(a,8,500,turn(15300)),undefined)
  // A newer revision still carries a useful state update, even if it was queued.
  const b=observe(a,9,2120,turn(16100))
  assert.equal(b.now,17300)
  assert.equal(b.server,16100)
  assert.equal(countdown(b.until,b.now).seconds,53)
  const c=observe(b,10,2250,{now:16600,deadline:76600,nextAt:0})
  assert.equal(countdown(c.until,c.now).seconds,60)
})
test('only an unchanged deadline preserves elapsed time across jitter',()=>{
  const a=observe(undefined,4,20,{now:25000,deadline:0,nextAt:40000})
  const b=observe(a,4,1700,{now:25200,deadline:0,nextAt:40000})
  assert.equal(countdown(b.until,b.now).seconds,14)
  const paused=observe(b,5,2000,{now:26800,deadline:0,nextAt:0})
  const restarted=observe(paused,6,2900,{now:27000,deadline:0,nextAt:42000})
  assert.equal(countdown(restarted.until,restarted.now).seconds,15)
  assert.equal(observe(undefined,1,5000,{now:100,deadline:0,nextAt:0}).now,100)
})
