// Run with node scripts/verify-poker.mjs. All data is generated in memory.
import assert from 'node:assert/strict'
import {performance} from 'node:perf_hooks'
import {cmpScore, evaluate5, evaluate7} from '../lib/evaluator.mjs'

const deck = [...'shdc'].flatMap(suit =>
  Array.from({length:13}, (_,i) => ({rank:i+2, suit})))
const label = c => '--23456789TJQKA'[c.rank] + c.suit
const describe = cards => cards.map(label).join(' ')

function choose(n, k) {
  let value = 1
  for (let i = 1; i <= k; i++) value = value * (n-i+1) / i
  return value
}

// [category name, distinct tie-break scores, suit assignments per score].
// See docs/MATH.md. A royal flush is one of the 10 straight-flush scores.
const nonRuns = choose(13,5) - 10
const mixed = 4**5 - 4
const expected = [
  ['高牌', nonRuns, mixed],
  ['一对', 13*choose(12,3), choose(4,2)*4**3],
  ['两对', choose(13,2)*11, choose(4,2)**2*4],
  ['三条', 13*choose(12,2), choose(4,3)*4**2],
  ['顺子', 10, mixed],
  ['同花', nonRuns, 4],
  ['葫芦', 13*12, choose(4,3)*choose(4,2)],
  ['四条', 13*12, 4],
  ['同花顺', 10, 4],
]

// Independent check for 5–7 cards. Bit r denotes rank r. Work directly
// with rank sets rather than sorting or enumerating five-card subsets.
const high = bits => 31 - Math.clz32(bits)
function top(bits, n) {
  const result = []
  while (bits && result.length < n) {
    const rank = high(bits)
    result.push(rank)
    bits ^= 1 << rank
  }
  return result
}
function straight(bits) {
  if (bits & (1 << 14)) bits |= 1 << 1
  const ends = bits & (bits << 1) & (bits << 2) & (bits << 3) & (bits << 4)
  return ends ? high(ends) : 0
}
function directScore(cards) {
  const suits = {s:0, h:0, d:0, c:0}
  let ranks = 0, pairs = 0, trips = 0, quads = 0
  for (const {rank,suit} of cards) {
    const bit = 1 << rank
    // Each set represents "at least N". Update the largest N first.
    quads |= trips & bit
    trips |= pairs & bit
    pairs |= ranks & bit
    ranks |= bit
    suits[suit] |= bit
  }
  let flush
  for (const suit of 'shdc') {
    const bits = suits[suit]
    // Remove four lowest bits. Is there a fifth?
    let remaining = bits
    for (let i=0; i<4 && remaining; i++) remaining &= remaining-1
    if (!remaining) continue
    const highCard = straight(bits)
    if (highCard) return [8,highCard]
    flush = bits
    break // Two different suits cannot both contain five of seven cards.
  }
  if (quads) return [7, high(quads), high(ranks & ~quads)]
  if (trips) {
    const rank = high(trips)
    const other = pairs & ~(1 << rank)
    if (other) return [6, rank, high(other)]
  }
  if (flush) return [5, ...top(flush,5)]
  const run = straight(ranks)
  if (run) return [4, run]
  if (trips) return [3, high(trips), ...top(ranks & ~trips,2)]
  if (pairs) {
    const [a,b] = top(pairs,2)
    if (b) return [2, a, b, high(ranks & ~(1 << a) & ~(1 << b))]
    return [1, a, ...top(ranks & ~pairs,3)]
  }
  return [0, ...top(ranks,5)]
}

function checkScore(cards, actual) {
  const reference = directScore(cards)
  if (actual.length !== reference.length || reference.some((v,i) => actual[i] !== v)) {
    assert.deepEqual(actual, reference, describe(cards) + ' · 引擎 ' + actual + ' · 参考 ' + reference)
  }
}

// Each component fits in a base-15 digit. Pad to six digits so integer
// order can be compared against cmpScore without relying on cmpScore itself.
function sortableKey(score) {
  let key = 0
  for (let i=0; i<6; i++) key = key*15 + (score[i] ?? 0)
  return key
}

function verifyFive() {
  const counts = expected.map(() => 0)
  const classes = new Map()
  const n = deck.length
  for (let a=0; a<n-4; a++)
    for (let b=a+1; b<n-3; b++)
      for (let c=b+1; c<n-2; c++)
        for (let d=c+1; d<n-1; d++)
          for (let e=d+1; e<n; e++) {
            const hand = [deck[a],deck[b],deck[c],deck[d],deck[e]]
            const score = evaluate5(hand)
            checkScore(hand, score)
            counts[score[0]]++
            const key = sortableKey(score)
            const group = classes.get(key)
            if (group) group.total++
            else classes.set(key, {score, total:1})
          }
  const sizes = expected.map(() => 0)
  let previous
  for (const key of [...classes.keys()].sort((a,b) => a-b)) {
    const {score,total} = classes.get(key)
    sizes[score[0]]++
    assert.equal(total, expected[score[0]][2], '同分组合数 ' + score)
    assert.equal(cmpScore(score, score), 0)
    if (previous) {
      assert.ok(cmpScore(previous, score)<0 && cmpScore(score, previous)>0,
        '比较顺序 ' + previous + ' / ' + score)
    }
    previous = score
  }
  console.table(expected.map(([name,size,multiplicity],i) => ({
    牌型:name, 理论组合:size*multiplicity, 实际组合:counts[i], 不同分数:sizes[i],
  })))
  assert.deepEqual(counts, expected.map(([,size,m]) => size*m))
  assert.deepEqual(sizes, expected.map(([,size]) => size))
  const checked = counts.reduce((a,b) => a+b,0)
  assert.equal(checked, choose(52,5))
  assert.equal(classes.size, 7462)
  console.log('五张牌穷举通过', checked, '种组合，', classes.size, '种不同分数')
}

// Select the combination at a zero-based lexicographic position by
// skipping all hands with an earlier prefix. No random sampling state.
function combinationAt(k, index) {
  const hand = []
  for (let i=0; i<deck.length && hand.length<k; i++) {
    const block = choose(deck.length-i-1, k-hand.length-1)
    if (index < block) hand.push(deck[i])
    else index -= block
  }
  assert.equal(hand.length,k)
  assert.equal(index,0)
  return hand
}
function verifySamples(k, samples) {
  const total = choose(deck.length,k)
  for (let i=0; i<samples; i++) {
    const hand = combinationAt(k, Math.floor(i*(total-1)/(samples-1)))
    const {score,best5,category,name} = evaluate7(hand)
    checkScore(hand, score)
    assert.equal(category, score[0])
    assert.equal(name, category===8 && score[1]===14 ? '皇家同花顺' : expected[category][0])
    assert.equal(best5.length,5)
    const input = new Set(hand.map(label))
    assert.equal(new Set(best5.map(label)).size,5)
    assert.ok(best5.every(c => input.has(label(c))), describe(hand))
    checkScore(best5, score)
  }
  console.log(k+' 张牌固定样本通过', samples, '/', total)
}

const start = performance.now()
verifyFive()
verifySamples(6,4096)
verifySamples(7,4096)
console.log('验证耗时', ((performance.now()-start)/1000).toFixed(2), '秒')
