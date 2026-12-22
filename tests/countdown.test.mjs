import {test} from 'node:test'
import assert from 'node:assert/strict'
import {countdown} from '../lib/countdown.ts'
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
