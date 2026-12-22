import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cmpScore,evaluate5,evaluate7} from '../lib/evaluator.mjs'

function cards(text) {
  const labels = text.split(' ')
  assert.equal(new Set(labels).size, labels.length, 'duplicate in fixture: '+text)
  return labels.map(label => {
    assert.match(label,/^[2-9TJQKA][shdc]$/)
    return {rank:'--23456789TJQKA'.indexOf(label[0]),suit:label[1]}
  })
}

test('fewer than five cards have no score, even with a four of a kind',()=>{
  assert.equal(evaluate7([]),null)
  assert.equal(evaluate7(cards('Ac Ah Ad As')),null)
})

test('all nine classes use category first, then the full tie-break in rank order',()=>{
  const rows = [
    ['2h 9c 4d As 8h',[0,14,9,8,4,2],'高牌'],
    ['4s Ts 4h Qd 2c',[1,4,12,10,2],'一对'],
    ['8h 2c Kd 2d 8c',[2,8,2,13],'两对'],
    ['As 3s 3d Kc 3h',[3,3,14,13],'三条'],
    ['Jd 7h 9c Th 8s',[4,11],'顺子'],
    ['Kd 3d 2d Jd Qd',[5,13,12,11,3,2],'同花'],
    ['4d Qs 4s Qd 4c',[6,4,12],'葫芦'],
    ['2h 2c Ac 2d 2s',[7,2,14],'四条'],
    ['5s 8s 6s 7s 9s',[8,9],'同花顺'],
    ['Kh Th Ah Jh Qh',[8,14],'皇家同花顺'],
  ]
  let previous
  for (const [text,score,name] of rows) {
    const hand = cards(text)
    assert.deepEqual(evaluate5(hand),score,text)
    const result = evaluate7(hand)
    assert.deepEqual(result.score,score,text)
    assert.equal(result.category,score[0])
    assert.equal(result.name,name)
    if (previous) {
      assert.ok(cmpScore(previous,score)<0)
      assert.ok(cmpScore(score,previous)>0)
    }
    previous = score
  }
})

test('ace can be low or high but cannot wrap a straight through king to two',()=>{
  assert.deepEqual(evaluate5(cards('Ac 2d 3s 4s 5h')),[4,5])
  assert.deepEqual(evaluate5(cards('5c 4c 3c 2c Ac')),[8,5])
  assert.deepEqual(evaluate5(cards('As Qh Kc 2d 3s')),[0,14,13,12,3,2])
  assert.deepEqual(evaluate7(cards('As 5c 2h 5s 4d 3d 6h')).score,[4,6])
})

test('choose the strongest full house, two pairs and kicker among overlapping groups',()=>{
  assert.deepEqual(evaluate7(cards('Kc Kd As Kh Ac Ah 2s')).score,[6,14,13])
  assert.deepEqual(evaluate7(cards('Kc Kh As 2d Ac 2h 2c')).score,[6,2,14])
  assert.deepEqual(evaluate7(cards('3c 3d 8s 8d 6d 6h 2c')).score,[2,8,6,3])
  assert.deepEqual(evaluate7(cards('7s 7c 7d 7h 4s Qd Qh')).score,[7,7,12])
})

test('a straight and a flush in the same seven cards need not be a straight flush',()=>{
  assert.deepEqual(evaluate7(cards('As Js 9s 7s 6s 8c Td')).score,[5,14,11,9,7,6])
  assert.deepEqual(evaluate7(cards('As 2s 3s 4s 5s 6s 7s')).score,[8,7])
  assert.deepEqual(evaluate7(cards('Ac 9c Jc Tc Qc Kc 2c')).score,[8,14])
})

test('neither suits nor unused hole cards break a tie when the board plays',()=>{
  const board = cards('Ac Kd Qs Jh Tc')
  const a = evaluate7([...cards('2c 4c'),...board])
  const b = evaluate7([...cards('5h 5s'),...board])
  assert.deepEqual(a.score,[4,14])
  assert.equal(cmpScore(a.score,b.score),0)
  assert.deepEqual(a.best5,board)
  assert.equal(cmpScore(evaluate5(cards('As 9s 8s 4s 2s')),evaluate5(cards('Ad 9d 8d 4d 2d'))),0)
})

test('turn and river preserve input order and use the last relevant kicker',()=>{
  const turn = cards('Ah 7c Js 7d 2s Tc')
  const river = [...turn,...cards('Qd')]
  const reversed = [...river].reverse()
  const original = structuredClone(river)
  const a = evaluate7(turn)
  const b = evaluate7(river)
  assert.deepEqual(a.score,[1,7,14,11,10])
  assert.deepEqual(b.score,[1,7,14,12,11])
  assert.deepEqual(evaluate5(b.best5),b.score)
  assert.deepEqual(evaluate7(reversed).score,b.score)
  assert.deepEqual(river,original)
  assert.ok(cmpScore(a.score,evaluate5(cards('7s 7h Ad Jc 9d')))>0)
})
