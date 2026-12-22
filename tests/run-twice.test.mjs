import {test} from 'node:test';
import assert from 'node:assert/strict';
import {create,apply,view,tick} from '../lib/game.ts';
import {ordinary} from './ordinary.mjs';
const now=100000,key=n=>String(n).padStart(40,'0');
const act=(t,type,id=t.turn,opts={})=>apply(t,{type,key:key(id),step:t.step,...opts},now);
function setup(n=2,stack=5000){
 const t=create('TESTONLY',{name:'甲',key:key(1)},now);
 for(let i=2;i<=n;i++)act(t,'join',i,{name:'P'+i});
 t.seats[1].chips=stack;act(t,'deal',1);ordinary(t);
 return t;
}
const yes=(t,id)=>act(t,'runVote',id,{twice:true});
function jam(t){act(t,'raise',t.turn,{amount:view(t,key(t.turn),now).legal.max});act(t,'call')}
test('25/50 and minimum to 100; settle once when refused or timed out',()=>{
 const a=setup();assert.deepEqual(a.seats.map(p=>p.bet),[25,50]);assert.equal(view(a,key(1),now).legal.min,100);
 act(a,'raise',1,{amount:105});assert.equal(a.target,105);
 for(const refuse of [true,false]){
  const t=setup();jam(t);assert.ok(t.vote);yes(t,1);assert.throws(()=>yes(t,1));
  assert.equal(view(t,key(1),now).seats[1].cards.length,0);
  if(refuse)act(t,'runVote',2,{twice:false});else tick(t,t.deadline);
  assert.equal(t.turn,0);assert.equal(t.board.length,5);assert.ok(!t.second);assert.equal(t.total,10000);
 }
});
test('both agree, same deck, common prefix, no duplicate dealt cards, next hand clears results',()=>{
 for(let stage=0;stage<3;stage++){
  const t=setup();
  while(t.street<stage)act(t,'call');
  const shared=t.board.slice();jam(t);yes(t,1);yes(t,2);
  assert.equal(t.second.length,5);assert.equal(t.runResults.length,2);
  assert.deepEqual(t.second.slice(0,shared.length),shared);
  const cards=[...t.board,...t.second.slice(shared.length),...t.seats.flatMap(s=>s.cards)];
  assert.equal(new Set(cards.map(c=>c.rank+c.suit)).size,cards.length);
  assert.equal(t.seats.reduce((n,p)=>n+p.chips,0),10000);
  assert.throws(()=>yes(t,2));
  t.seats.forEach(p=>p.chips=5000);apply(t,{type:'deal',key:key(1),step:t.step},now+3000);
  assert.ok(!t.second&&!t.vote&&!t.runResults);
 }
});
test('covering stack gets unmatched portion back, spectator cannot vote',()=>{
 const t=setup(2,1200);act(t,'raise',1,{amount:5000});act(t,'call',2);
 act(t,'join',3,{name:'新人'});assert.throws(()=>yes(t,3));
 yes(t,1);yes(t,2);assert.equal(t.total,2400);
 assert.equal(t.seats[0].chips-t.seats[0].won,3800);
 assert.equal(t.seats[0].chips+t.seats[1].chips,6200);
});
test('no twice offer after river or three-way all-in',()=>{
 const a=setup();while(a.street<3)act(a,'call');jam(a);assert.equal(a.turn,0);assert.ok(!a.vote);
 const b=setup(3);jam(b);act(b,'call');assert.equal(b.turn,0);assert.ok(!b.vote);
});
