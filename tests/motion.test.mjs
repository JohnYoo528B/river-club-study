import {test} from 'node:test'
import assert from 'node:assert/strict'
import {cues,frame,dealTiming} from '../lib/motion.ts'
import {apply,create,view} from '../lib/game.ts'
const key=n=>n.toString(16).padStart(40,'0')
const now=123450
function table(size){
  const t=create('TESTONLY',{type:'create',key:key(1),name:'A',timedRounds:true},now)
  for(let i=2;i<=size;i++)apply(t,{type:'join',name:'P'+i,key:key(i)},now)
  return t
}
function act(t,type,id=t.turn,extra={}){
  apply(t,{type,key:key(id),step:t.step,...extra},now)
}
const read=t=>frame(view(t,key(1),now))
test('new hands animate two rounds after the button in under 650ms, not on a resume',()=>{
  for(let n=2;n<=8;n++){
    const t=table(n),prev=read(t)
    act(t,'deal',1)
    const next=read(t)
    const [event]=cues(prev,next)
    assert.equal(event.kind,'deal')
    assert.deepEqual(event.order,[...Array.from({length:n-1},(_,i)=>i+2),1])
    const last=dealTiming(n,n*2-1)
    assert.ok(last.delay+last.flight+last.settle-41<=650)
    assert.deepEqual(cues(undefined,next),[])
    assert.deepEqual(cues(next,next),[])
    assert.deepEqual(cues(prev,next,true),[])
    for(const skip of [{turn:-1},{board:3},{step:next.step+3},{deal:7},{turn:0}]){
      assert.deepEqual(cues(prev,{...next,...skip}),[])
    }
    assert.equal(JSON.stringify(next).includes('cards'),false)
    assert.equal(JSON.stringify(next).includes('name'),false)
  }
})
test('chat, server heartbeat and repeated snapshots do not replay effects',()=>{
  const t=table(3)
  act(t,'deal',1)
  const before=read(t)
  act(t,'chat',2,{body:'ok',mid:'a'})
  assert.deepEqual(cues(before,read(t)),[])
  act(t,'fold')
  const folded=read(t)
  assert.deepEqual(cues(before,folded).map(x=>x.kind),['fold','turn'])
  const watcher=frame(view(t,key(2),now))
  act(t,'showFold',1,{handId:t.hand,op:key(200)})
  assert.deepEqual(cues(folded,read(t)),[])
  assert.deepEqual(cues(watcher,frame(view(t,key(2),now))),[{kind:'expose',id:1}])
  const next=read(t)
  act(t,'call')
  assert.deepEqual(cues(next,read(t)).map(x=>x.kind),['pay','turn'])
})
test('showdown turns over the other hand without turning the viewer’s own cards again',()=>{
  const t=table(2)
  act(t,'deal',1)
  let prev
  while(t.turn){prev=read(t);act(t,'call')}
  assert.deepEqual(cues(prev,read(t)).filter(x=>x.kind==='expose'),[{kind:'expose',id:2}])
})
test('only newly dealt board cards flip, even if a second run starts after a shared turn',()=>{
  const t=table(2)
  act(t,'deal',1)
  const start=read(t)
  const flop={...start,step:start.step+1,board:3}
  const turn={...flop,step:flop.step+1,board:4,turn:-1}
  const end={...turn,step:turn.step+1,board:5,second:5,turn:0}
  assert.deepEqual(cues(start,flop)[0],{kind:'board',row:0,from:0,to:3})
  assert.deepEqual(cues(flop,turn).map(e=>e.kind),['board','vote'])
  assert.deepEqual(cues(turn,end).filter(e=>e.kind==='board'),[
    {kind:'board',row:0,from:4,to:5},{kind:'board',row:1,from:4,to:5}
  ])
  assert.deepEqual(cues(end,end),[])
  assert.deepEqual(cues(start,end),[])
})
test('reset cannot reuse a previous deal identifier even when the hand number repeats',()=>{
  const t=table(2)
  act(t,'deal',1);act(t,'fold')
  const ended=read(t)
  t.seats[1].chips+=t.seats[0].chips
  t.seats[0].chips=0
  act(t,'reset',1)
  const next=read(t)
  assert.equal(ended.hand,next.hand)
  assert.equal(ended.deal+1,next.deal)
  assert.deepEqual(cues(ended,next).map(e=>e.kind),['deal'])
})
