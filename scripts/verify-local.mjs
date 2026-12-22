// Opt-in integration run against a fresh local copy of this example.
// Never use an existing room. No credentials, room names or cards go to stdout.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'

const endpoint='http://127.0.0.1:8787/api/table'
const token=()=>randomBytes(20).toString('hex')
const keys=Array.from({length:8},token)
let requests=0,conflicts=0,views=0
async function request(body,expected=200){
  for(let retry=0;retry<=3;retry++){
    const response=await fetch(endpoint,{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
      headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    })
    requests++
    if(response.status===409&&retry<3){conflicts++;await response.text();continue}
    assert.equal(response.status,expected,'unexpected status for '+body.type+' ('+response.status+')')
    assert.match(response.headers.get('Cache-Control')??'',/no-store/)
    if(expected===204)return
    const data=await response.json()
    if(data.table){
      const t=data.table
      assert.ok(!('deck' in t))
      assert.ok(t.seats.some(p=>p.id===t.me))
      for(const p of t.seats){
        assert.ok(!('key' in p))
        assert.equal(p.cards.length,(p.id===t.me||p.shown)&&p.playing?2:0)
      }
      assert.ok(keys.every(k=>!JSON.stringify(data).includes(k)))
      views++
    }
    return data
  }
}
const room=await request({type:'create',name:'p1',key:keys[0],timedRounds:false})
const code=room.table.code
const command=(i,type,opts={})=>({type,key:keys[i],code,op:token(),...opts})
const poll=(i,more={})=>request({type:'poll',code,key:keys[i],...more})
const join=i=>command(i,'join',{name:'p'+(i+1)})
const results=await Promise.all([0,1,2,3].map(i=>i===0?room:request(join(i))))
const idToKey=new Map(results.map(({table},i)=>[table.me,i]))
let current=await poll(0)
assert.equal(current.table.seats.length,4)
await poll(1)
await request({type:'poll',code,key:keys[0],since:current.v},204)
const duplicate=async a=>{
  const copies=await Promise.all([request(a),request(a),request(a)])
  for(const r of copies.slice(1))assert.equal(r.v,copies[0].v,'duplicate changed revision')
  return copies[0]
}
const initial=command(0,'deal',{step:current.table.step,dealId:0})
current=await duplicate(initial)
assert.equal(current.table.dealId,1)
const first=current.table
const actor=idToKey.get(first.turn)
const late=command(actor,'fold',{step:first.step,dealId:first.dealId})
current=await duplicate(command(actor,'raise',{step:first.step,dealId:first.dealId,amount:150}))
await request(late,400)
assert.equal((await poll(idToKey.get(current.table.turn))).table.legal.min,250)
const participant=await duplicate(join(4))
assert.equal(participant.table.seats.find(p=>p.id===participant.table.me).playing,false)
const seating=participant.table.seats.map(p=>[p.id,p.seatNo])
const chat=command(4,'chat',{body:'test',mid:'m1'})
const table=await duplicate(chat)
assert.equal(table.table.lines.filter(l=>l.who==='p5'&&l.body==='test').length,1)
let turns=0
while(current.table.turn>0){
  const {turn,step,dealId}=current.table
  assert.ok(++turns<28)
  const action=command(idToKey.get(turn),'call',{step,dealId})
  current=await duplicate(action)
}
assert.equal(current.table.turn,0)
assert.equal(current.table.finalists.length,4)
assert.equal(current.table.pot,600)
const sync=await Promise.all([0,1,2,3,4].map(i=>poll(i)))
for(const {table:t} of sync){
  assert.deepEqual(t.seats.map(p=>[p.id,p.seatNo]),seating)
  assert.deepEqual(t.finalists,current.table.finalists)
  assert.equal(t.scores.reduce((n,p)=>n+p.delta,0),0)
}
const release=command(4,'leave',{dealId:1,step:current.table.step})
assert.ok((await request(release)).left)
await request({type:'poll',code,key:keys[4]},403)
assert.equal((await poll(0)).table.seats.length,4)
console.log(JSON.stringify({done:true,requests,conflicts,views,turns,profiles:5}))
