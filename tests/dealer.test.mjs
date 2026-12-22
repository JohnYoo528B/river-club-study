import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apply, create, view, tick, settle} from '../lib/game.ts';
import {evaluate7} from '../lib/evaluator.mjs';
import {ordinary} from './ordinary.mjs';
const now=Date.now();
const key=i=>String(i).padStart(40,'0');
function table(n){
  const t=create('ABCDEFGH',{name:'p1',key:key(1)},now);
  for(let i=2;i<=n;i++)apply(t,{type:'join',key:key(i),name:'p'+i},now);
  return t;
}
function act(t,type,amount,id=t.turn||t.host){return apply(t,{type,amount,step:t.step,key:key(id)},now)}
const cards=x=>x.split(' ').map(y=>({rank:'--23456789TJQKA'.indexOf(y[0]),suit:y[1]}));
test('rank and low ace',()=>{
  assert.equal(evaluate7(cards('Ah 2c 3h 4s 5d 7d Kc')).score[1],5);
  assert.equal(evaluate7(cards('Ad Kd Td Jd Qd 6s 2s')).name,'皇家同花顺');
  assert.equal(evaluate7(cards('Ad Ac Ah As Jd Td Th')).name,'四条');
});
test('heads-up button, hidden cards, option, order, timeout and stale actions',()=>{
  const t=table(2); act(t,'deal');ordinary(t);
  assert.deepEqual([t.turn,t.sb,t.bb],[1,1,2]);
  assert.equal(view(t,key(1),now).seats[1].cards.length,0);
  assert.equal(JSON.stringify(view(t,key(2),now)).includes(key(1)),false);
  assert.throws(()=>act(t,'call',0,2));
  const step=t.step;
  act(t,'call');assert.throws(()=>apply(t,{type:'call',key:key(2),step},now));
  assert.equal(t.turn,2);act(t,'call');assert.equal(t.turn,2);
  assert.equal(t.board.length,3);
  tick(t,t.deadline+1);assert.equal(t.turn,1);act(t,'raise',100);
  tick(t,t.deadline+1);assert.equal(t.turn,0);assert.equal(t.reveal,false);
  assert.equal(view(t,key(2),now).seats[0].cards.length,0);
  assert.equal(t.seats[0].chips,5050);
});
test('side pots and unequal stack refund',()=>{
  const t=table(3);act(t,'deal');
  t.board=cards('2d 3d 4s 9h Th'); t.street=3;
  t.seats.forEach((p,i)=>{p.cards=cards(['Ad As','Kh Ks','Qd Qs'][i]);p.chips=0;p.paid=[100,300,600][i]});
  settle(t,now);
  assert.deepEqual(t.seats.map(s=>s.chips),[300,400,300]);
  assert.equal(t.total,700);
});
test('split pot and odd chip left of button',()=>{
  const t=table(3);act(t,'deal');
  t.board=cards('Td Jd Qd Kd Ad');t.street=3;
  t.seats.forEach((p,i)=>{p.chips=0;p.paid=55;p.folded=i===2});
  settle(t,now);
  assert.deepEqual(t.seats.map(s=>s.chips),[82,83,0]);
});
test('a short exact all-in may include odd chips but cannot reopen betting',()=>{
  const t=table(3);t.seats[1].chips=104; act(t,'deal');act(t,'raise',100);assert.throws(()=>act(t,'raise',103));
  act(t,'raise',104);act(t,'call');
  assert.equal(view(t,key(1),now).legal.canRaise,false);
});
test('mid-hand join, recovery, privacy, host and duplicates',()=>{
  const t=table(2);act(t,'deal');
  const a={key:key(3),name:'小王',type:'join'};
  apply(t,a,now);apply(t,a,now);assert.equal(t.seats.length,3);
  assert.equal(view(t,key(3),now).seats.flatMap(s=>s.cards).length,0);
  assert.throws(()=>apply(t,{...a,key:key(4)},now));
  assert.throws(()=>apply(t,{key:key(2),type:'claim'},now));
  apply(t,{key:key(2),type:'claim'},now+70000);assert.equal(t.host,2);
});
test('chip and deck invariants over 1400 random hands',()=>{
  let seed=12;
  const r=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296};
  for(let k=0;k<1400;k++){
    const t=table(2+k%7);
    t.seats.forEach(s=>s.chips=Math.floor(r()*450)+1);
    const sum=t.seats.reduce((a,b)=>a+b.chips,0);
    act(t,'deal');
    const known=[...t.deck,...t.board,...t.seats.flatMap(p=>p.cards)];
    assert.equal(new Set(known.map(c=>c.rank+c.suit)).size,known.length);
    assert.equal(known.length,t.turn?52-t.street:t.seats.length*2+5);
    while(t.turn){
      if(t.vote){tick(t,t.deadline);break}
      assert(t.step<180);
      const o=view(t,key(t.turn),now).legal;
      const n=r();
      if(n<.16)act(t,'fold');
      else if(n<.58&&o.canRaise)act(t,'raise',r()<.4?o.max:o.min);
      else act(t,'call');
    }
    assert(t.result.length>0);
    assert(t.seats.every(s=>s.chips>=0||(t.sevenTwo&&s.id!==t.sevenTwo.winner&&s.chips>=-50)));
    assert.equal(t.seats.reduce((a,b)=>a+b.chips,0),sum);
  }
});
