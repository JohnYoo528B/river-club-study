import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, create, tick, view } from '../lib/game.ts';
const start=1_000_000;
const key=i=>String(i).padStart(40,'0');
function table(n,timedRounds=true){
  const t=create('TESTONLY',{type:'create',name:'P1',key:key(1),timedRounds},start);
  for(let i=2;i<=n;i++) run(t,'join',i);
  return t;
}
function run(t,type,user=t.turn||t.host,now=start,opts={}){
  return apply(t,{type,key:key(user),name:'P'+user,step:t.step,...opts},now);
}
function finish(t,now=start){
  while(t.turn)run(t,'fold',t.turn,now);
}
const map=t=>t.seats.map(s=>[s.id,s.seatNo]);
test('2–8 viewers share identical places across a complete button rotation, with individual hands',()=>{
  for(let n=2;n<=8;n++){
    const t=table(n);const fixed=map(t);
    for(let r=0;r<n;r++){
      run(t,'deal',r?t.button:t.host,start+100*r);
      assert.equal(t.button,r+1);
      assert.equal(t.sb,n===2?t.button:(r+1)%n+1);
      assert.equal(t.bb,n===2?(r+1)%n+1:(r+2)%n+1);
      for(const s of t.seats){
        const v=view(t,s.key,start);
        assert.deepEqual(map(v),fixed);
        assert.deepEqual(v.seats.flatMap(x=>x.cards),s.cards);
      }
      finish(t,start+100*r+1);
    }
  }
});
test('button leaves: preserve holes and next seat in clockwise order',()=>{
  const t=table(8);run(t,'deal');finish(t);
  run(t,'deal');finish(t);assert.equal(t.button,2);
  run(t,'leave',2);run(t,'join',9);
  assert.deepEqual(map(t),[[1,1],[9,2],[3,3],[4,4],[5,5],[6,6],[7,7],[8,8]]);
  assert.equal(tick(t,start+15000),true);
  assert.equal(t.button,3);assert.equal(t.sb,4);assert.equal(t.bb,5);
});
test('late join and legacy snapshots do not move a seat during a hand',()=>{
  const t=table(6,false);run(t,'deal');
  for(const p of t.seats)delete p.seatNo;
  delete t.buttonSeat;delete t.timedRounds;delete t.nextAt;
  const before=JSON.stringify(t);
  assert.deepEqual(view(t,key(1),start).seats.map(s=>s.seatNo),[1,2,3,4,5,6]);
  assert.equal(JSON.stringify(t),before);
  const prev=t.turn,btn=t.button,step=t.step;
  run(t,'join',7);
  assert.deepEqual([t.button,t.turn,t.step],[btn,prev,step]);
  assert.equal(t.seats.at(-1).cards.length,0);
  assert.throws(()=>run(t,'schedule',1,start,{timedRounds:true}));
  finish(t);
  assert.equal(tick(t,start+16000),false);
  run(t,'schedule',1,start+16000,{timedRounds:true});
  assert.equal(t.nextAt,start+31000);
});
test('only last dealer can advance, no duplicate on a stale manual request',()=>{
  const t=table(4);
  assert.equal(tick(t,start+16000),false);
  assert.throws(()=>run(t,'deal',2));
  run(t,'deal');finish(t);run(t,'deal');finish(t);
  const step=t.step;
  assert.equal(t.button,2);
  assert.throws(()=>run(t,'deal',1));
  run(t,'deal',2,start+14999);
  assert.equal(tick(t,start+15000),false);
  assert.throws(()=>run(t,'deal',2,start+15000,{step}));
  assert.equal(t.hand,3);
});
test('exactly one auto-deal after 15 s, concurrent loser cannot fire another',()=>{
  const t=table(5);run(t,'deal');finish(t);const step=t.step;
  assert.equal(t.nextAt,start+15000);
  assert.equal(tick(t,start+14999),false);
  assert.equal(tick(t,start+15000),true);
  assert.equal(tick(t,start+15001),false);
  assert.throws(()=>run(t,'deal',1,start+15001,{step}));
  assert.equal(t.hand,2);assert.equal(t.nextAt,0);
});
test('too few eligible players cancels the timer, two returning players get a fresh interval',()=>{
  const t=table(2);run(t,'deal');finish(t);
  run(t,'leave',2,start+200);
  assert.equal(tick(t,start+15000),true);
  assert.equal(t.nextAt,0);assert.equal(t.hand,1);
  run(t,'join',3,start+15500);
  tick(t,start+16000);assert.equal(t.nextAt,start+31000);
  assert.equal(tick(t,start+30999),false);
  assert.equal(tick(t,start+31000),true);assert.equal(t.hand,2);
});
test('last stack never triggers a reset and the host can turn the timer off',()=>{
  const t=table(2);t.seats[1].chips=0;t.hand=1;t.ended=start;
  assert.equal(tick(t,start+16000),false);
  assert.deepEqual(t.seats.map(s=>s.chips),[5000,0]);
  const u=table(3);run(u,'deal');finish(u);
  run(u,'schedule',1,start+5,{timedRounds:false});
  assert.equal(tick(u,start+16000),false);
  assert.equal(u.hand,1);
});