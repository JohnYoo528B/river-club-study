// The dealer is authoritative. A Table never crosses the network, only view() does.
import { cmpScore, evaluate7 } from "./evaluator.mjs";
import { below, canBuild } from './chips.mjs';

export type Card = {rank: number, suit: string};
type Seat = {
  seatNo?:number,shown?:boolean,
  returned?:number, queuedReturn?:number, kickSeq?:number, kickBy?:number,
  lastOp?:string, added?:number, refills?:number, queuedRefill?:number, refillSeq?:number,
  id:number, key:string, name:string, seen:number, icon:number, chips:number, cards:Card[],
  bet:number, paid:number, folded:boolean, acted:number, pending:boolean, label:string, won:number,
  handName:string, lastChat:number, lastMessage:string
};
type Score={id:number,name:string,added:number,returned?:number,refills:number,stack:number,delta:number,left:boolean};
function score(p:Seat,active=false,left=false):Score{
  const stack=p.chips+(active?p.paid:0);
  const returned=p.returned??0,added=p.added??0;
  return {id:p.id,name:p.name,added,returned,refills:p.refills??0,stack,delta:stack+returned-START-added,left};
}
function scores(t:Table){return [...(t.departed??[]),...t.seats.map(p=>score(p,!!t.turn))]}
export type Table = {
  // Monotonically identifies a deal, including a new session that reuses hand 1.
  dealId?:number,
  standardRaises?:boolean, sevenTwo?:{winner:number,total:number,count:number},
  newBlinds?:boolean, vote?:{ids:number[],yes:number[]},
  second?:Card[],runResults?:string[],
  finalists?:{id:number,seatNo:number,name:string,won:number,handName:string}[],

  tracked?:boolean,departed?:Score[],previous?:Score[],incomplete?:boolean,
  buttonSeat?:number,
  timedRounds?:boolean, nextAt?:number,
  code:string, serial:number, host:number, seats:Seat[], hand:number, button:number, sb:number, bb:number,
  deck:Card[], board:Card[], street:number, turn:number, step:number, deadline:number, target:number,
  minRaise:number, total:number, result:string[], reveal:boolean, lines:Line[], lineNo:number, ended:number
};
type Line = {id:number,who:string,body:string,at:number};
export type Input = {type:string, key:string, code?:string, name?:string, icon?:number, step?:number, timedRounds?:boolean,
  twice?:boolean,op?:string,refillSeq?:number,kickSeq?:number,handId?:number,dealId?:number,during?:boolean,
  amount?:number, body?:string, mid?:string, id?:number, since?:number};
const MAX = 8, START = 5000, SB = 25, BB = 50, CLOCK = 60_000;
const SEVEN_TWO_BONUS=50;
const HAND_INTERVAL=15_000;
export class GameError extends Error {}
function check(ok:unknown, msg:string): asserts ok { if (!ok) throw new GameError(msg) }
function text(value:unknown, n:number) {
  check(typeof value==='string','请填写内容');
  return [...value.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim()].slice(0,n).join('');
}
function rand(limit:number) {
  const buf=new Uint32Array(1);
  do { crypto.getRandomValues(buf) } while (buf[0]>=Math.floor(4294967296/limit)*limit);
  return buf[0]%limit;
}
export function roomCode(){
  const abc='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({length:8},()=>abc[rand(abc.length)]).join('');
}
function deck(){
  const d:Card[]=[];
  for(const suit of 'shdc') for(let rank=2;rank<=14;rank++) d.push({rank,suit});
  for(let i=51;i>0;i--){ const j=rand(i+1); [d[i],d[j]]=[d[j],d[i]] }
  return d;
}
function log(t:Table,body:string,who=''){
  t.lines.push({id:++t.lineNo,who,body,at:Date.now()});
  if(t.lines.length>100)t.lines.shift();
}
const fresh=()=>({cards:[] as Card[],bet:0,paid:0,folded:false,acted:-1,pending:false,label:'',won:0,handName:''});
function online(s:Seat,now:number){return now-s.seen<36_000}
function ready(t:Table,now:number){
  return t.seats.filter(s=>online(s,now)&&s.chips>0).length>=2;
}
function starter(t:Table,now:number){
  // If a paused seat held the deal button, do not wait on that player.
  const dealer=t.timedRounds&&t.hand>0?t.seats.find(p=>p.id===t.button):undefined;
  if(dealer&&dealer.chips>=0)return dealer.id;
  const host=t.seats.find(p=>p.id===t.host);
  if(host&&host.chips>=0)return host.id;
  return t.seats.find(p=>online(p,now)&&p.chips>0)?.id??t.host;
}
function credit(t:Table,s:Seat,amount:number){
  s.chips+=amount;
  s.added=(s.added??0)+amount;
  s.refills=(s.refills??0)+1;
  delete s.queuedRefill;
  log(t,s.name+' 自主补充 '+amount+' 虚拟筹码');
}
function returnChips(t:Table,s:Seat,amount:number){
  delete s.queuedReturn;
  if(amount>s.chips){
    log(t,s.name+' 结算后余额不足，已取消本次退码');
    return;
  }
  s.chips-=amount;
  s.returned=(s.returned??0)+amount;
  log(t,s.name+' 退回 '+amount+' 虚拟筹码，剩余 '+s.chips);
}
function depart(t:Table,target:Seat,now:number,kicked:boolean){
  fixSeats(t);
  (t.departed??=[]).push(score(target,false,true));
  if(t.departed.length>80){t.departed.shift();t.incomplete=true}
  t.seats=t.seats.filter(p=>p!==target);
  if(t.host===target.id){
    t.host=(t.seats.find(p=>online(p,now))||t.seats[0])?.id||0;
    for(const p of t.seats)if(p.kickBy){delete p.kickBy;p.kickSeq=(p.kickSeq??0)+1}
  }
  log(t,(kicked?'房主已移除 '+target.name:target.name+' 离桌')+(target.chips<0?'，结算余额 '+target.chips:''));
}
// Fill the gaps in legacy room metadata only before a roster change or deal.
// A seat number is a table position, never the identity used for private cards.
function fixSeats(t:Table){
  const taken=new Set(t.seats.map(s=>s.seatNo).filter(Boolean));
  let next=1;
  for(const p of t.seats){
    if(p.seatNo)continue;
    while(taken.has(next))next++;
    p.seatNo=next++;
  }
  t.seats.sort((a,b)=>a.seatNo!-b.seatNo!);
  if(t.buttonSeat==null)t.buttonSeat=t.seats.find(p=>p.id===t.button)?.seatNo??0;
}
function sit(t:Table,a:Input,now:number){
  const name=text(a.name,10);
  check(name,'请先取个昵称');
  check(!t.seats.some(s=>s.name===name),'昵称已有人使用，换一个吧');
  check(t.seats.length<MAX,'本桌 8 个座位已满');
  fixSeats(t);
  const id=++t.serial;
  // Seat new arrivals clockwise. Reuse a gap only once the far end is occupied.
  let seatNo=(t.seats.at(-1)?.seatNo??0)+1;
  if(seatNo>MAX){
    seatNo=1;
    while(t.seats.some(p=>p.seatNo===seatNo))seatNo++;
  }
  t.seats.push({id,seatNo,key:a.key,name,seen:now,icon:Number.isInteger(a.icon)?Math.abs(a.icon!%8):0,chips:START,...fresh(),lastChat:0,lastMessage:''});
  t.seats.sort((a,b)=>a.seatNo!-b.seatNo!);
  if(!t.host)t.host=id;
  log(t,name+' 入座'+(t.turn?'，下一手参与':''));
}
export function create(code:string,a:Input,now:number):Table{
  const t:Table={code,tracked:true,timedRounds:a.timedRounds===true,nextAt:0,serial:0,host:0,seats:[],hand:0,button:0,sb:0,bb:0,deck:[],board:[],street:0,
    turn:0,step:0,deadline:0,target:0,minRaise:BB,total:0,result:[],reveal:false,lines:[],lineNo:0,ended:0};
  sit(t,a,now);
  return t;
}
function after(t:Table,id:number){
  const i=t.seats.findIndex(s=>s.id===id)+1;
  return [...t.seats.slice(i),...t.seats.slice(0,i)];
}
const live=(p:Seat)=>p.cards.length>0&&!p.folded;
const able=(p:Seat)=>live(p)&&p.chips>0;
// A raise can reopen betting. Only preview players currently waiting on this street.
function pendingAfter(t:Table,last:number){
  return after(t,last).find(p=>p.id!==last&&able(p)&&p.pending);
}
function pay(p:Seat,amount:number) {
  const v=Math.min(p.chips,amount);
  p.chips-=v; p.bet+=v; p.paid+=v;
}
function deal(t:Table,now:number){
  check(!t.turn,'牌局已经开始');
  check(t.timedRounds||!t.hand||now-t.ended>=2500,'稍等一下，让大家看看结果');
  fixSeats(t);
  const joined=t.seats.filter(s=>online(s,now)&&s.chips>0);
  check(joined.length>=2,'至少需要两名有筹码的在线玩家');
  t.dealId=(t.dealId??t.hand)+1;
  const btn=joined.find(p=>p.seatNo!>t.buttonSeat!)??joined[0];
  t.buttonSeat=btn.seatNo;
  t.newBlinds=true;
  // Switch the whole table at a deal boundary, including rooms created before this release.
  t.standardRaises=true;
  delete t.sevenTwo;
  delete t.vote;delete t.second;delete t.runResults;delete t.finalists;
  t.nextAt=0;
  const order=after(t,btn.id).filter(p=>joined.includes(p));
  const sb=joined.length===2?btn:order[0];
  const bb=joined.length===2?order[0]:order[1];
  Object.assign(t,{hand:t.hand+1,button:btn.id,sb:sb.id,bb:bb.id,board:[],deck:deck(),result:[],
    street:0,reveal:false,minRaise:BB,target:BB,total:0,ended:0});
  for(const s of t.seats) Object.assign(s,fresh(),{shown:false,pending:joined.includes(s)});
  for(let i=0;i<2;i++) for(const s of order)s.cards.push(t.deck.pop()!);
  pay(sb,SB);pay(bb,BB);
  sb.label='小盲 '+sb.bet; bb.label='大盲 '+bb.bet;
  log(t,'第 '+t.hand+' 手 · '+btn.name+' 坐庄，'+sb.name+' 小盲 '+sb.bet+'，'+bb.name+' 大盲 '+bb.bet+' · 异色 7–2 独赢每人付 50');
  advance(t,bb.id,now);
}
function drawStreet(t:Table){
  t.street++; t.deck.pop();
  const dealt=t.deck.splice(-1*(t.street===1?3:1));
  t.board.push(...dealt);
  log(t,['','翻牌','转牌','河牌'][t.street]+' · '+dealt.map(c=>('  23456789TJQKA'[c.rank])+('♠♥♦♣'['shdc'.indexOf(c.suit)])).join(' '));
}
// A negative turn blocks ordinary actions and re-deals during consent.
function finishBetting(t:Table,now:number){
  const finalists=t.seats.filter(live);
  if(t.newBlinds&&t.street<3&&finalists.length===2&&finalists.some(p=>p.chips===0)){
    t.vote={ids:finalists.map(p=>p.id),yes:[]};
    t.turn=-1;t.step++;t.deadline=now+15000;
    log(t,'两人进入全下摊牌，等待双方选择是否发两次');
    return;
  }
  settle(t,now);
}
function awardSevenTwo(t:Table,winner:Seat){
  const [a,b]=winner.cards;
  if(!a||!b||a.suit===b.suit||Math.min(a.rank,b.rank)!==2||Math.max(a.rank,b.rank)!==7)return;
  // Include folded hands, never observers. This is independent of every pot and uncalled refund.
  const payers=t.seats.filter(p=>p!==winner&&p.cards.length===2);
  if(!payers.length)return;
  const total=payers.length*SEVEN_TWO_BONUS;
  for(const p of payers)p.chips-=SEVEN_TWO_BONUS;
  winner.chips+=total;
  winner.shown=true;
  t.sevenTwo={winner:winner.id,total,count:payers.length};
  const cards=winner.cards.map(c=>c.rank+'♠♥♦♣'['shdc'.indexOf(c.suit)]).join(' ');
  log(t,winner.name+' 亮出 '+cards+'，异色 7–2 独赢 +'+total+' · '+payers.map(p=>p.name).join('、')+' 各付 50');
  t.result.push('异色 7–2 奖励 +'+total);
}
export function settle(t:Table,now:number,twice=false){
  delete t.vote;
  const players=after(t,t.button).filter(s=>s.paid>0);
  const alive=t.seats.filter(live);
  const show=alive.length>1;
  const shared=t.board.slice(),street=t.street;
  const runs=twice?2:1;
  const outcomes=[];
  for(let r=0;r<runs;r++){
    t.board=shared.slice();t.street=street;
    if(twice)log(t,'第 '+(r+1)+' 组公共牌');
    if(show)while(t.street<3)drawStreet(t);
    const rank=new Map<number,number[]>(),names=new Map<number,string>();
    if(show)for(const p of alive){
      const best=evaluate7([...p.cards,...t.board])!;
      names.set(p.id,best.name);rank.set(p.id,best.score);
      if(!r)p.handName=best.name;
    }
    outcomes.push({cards:t.board,rank,names,awards:new Map<number,number>()});
  }
  t.board=outcomes[0].cards;
  if(twice)t.second=outcomes[1].cards;
  t.reveal=show;
  const potWinners=new Set<Seat>();
  let prev=0;
  t.total=0;
  for(const level of [...new Set(players.map(p=>p.paid))].sort((a,b)=>a-b)){
    const involved=players.filter(p=>p.paid>=level);
    const pot=(level-prev)*involved.length;
    prev=level;
    if(involved.length===1){involved[0].chips+=pot;log(t,'退回 '+involved[0].name+' 未跟注部分 '+pot);continue}
    const eligible=involved.filter(live);
    t.total+=pot;
    outcomes.forEach(({rank,awards},r)=>{
      const part=Math.floor(pot/runs)+(r<pot%runs?1:0);
      let winners=alive;
      if(show){
        check(eligible.length,'分池失败');
        const high=eligible.reduce((a,b)=>cmpScore(rank.get(a.id)!,rank.get(b.id)!)>=0?a:b);
        winners=eligible.filter(s=>cmpScore(rank.get(s.id)!,rank.get(high.id)!)===0);
      }
      winners.forEach((p,i)=>{
        potWinners.add(p);
        const n=Math.floor(part/winners.length)+(i<part%winners.length?1:0);
        p.chips+=n;p.won+=n;
        awards.set(p.id,(awards.get(p.id)??0)+n);
      });
    });
  }
  if(twice){
    t.runResults=outcomes.map(({awards,names},i)=>
      (i?'B':'A')+' · '+alive.filter(p=>awards.get(p.id)).map(p=>p.name+' '+awards.get(p.id)+' '+names.get(p.id)).join(' / '));
    for(const line of t.runResults)log(t,line);
    for(const p of alive)p.handName='';
  }
  t.result=alive.filter(p=>p.won>0).map(p=>p.name+' 赢得 '+p.won+(p.handName?' · '+p.handName:''));
  // Keep the public result tied to the original seats, even after a departure or seat reuse.
  t.finalists=alive.map(p=>({id:p.id,seatNo:p.seatNo??t.seats.indexOf(p)+1,name:p.name,won:p.won,handName:p.handName}));
  for(const s of t.seats){s.bet=0;s.pending=false}
  t.deck=[];t.turn=0;t.step++;t.deadline=0;t.ended=now;
  log(t,t.result.join('，'));
  // A sweep of all boards and contested pots pays once. A chop never qualifies.
  if(t.standardRaises&&potWinners.size===1)awardSevenTwo(t,[...potWinners][0]);
  // Settle all pots before changing stacks or taking a departing player's snapshot.
  for(const p of t.seats){
    if(p.queuedRefill)credit(t,p,p.queuedRefill);
    if(p.queuedReturn)returnChips(t,p,p.queuedReturn);
  }
  for(const p of t.seats.filter(p=>p.kickBy===t.host&&p.id!==t.host))depart(t,p,now,true);
  const paused=t.seats.filter(p=>p.chips<0);
  if(paused.length&&t.sevenTwo)log(t,paused.map(p=>p.name+' '+p.chips).join('、')+' 暂停入局，可补码至正数或结算离桌');
  t.nextAt=t.timedRounds&&ready(t,now)?now+HAND_INTERVAL:0;
}
function advance(t:Table,last:number,now:number){
  for(;;){
    if(t.seats.filter(live).length===1)return settle(t,now);
    const actors=t.seats.filter(able);
    if(actors.length===1){
      const otherMax=Math.max(0,...t.seats.filter(s=>live(s)&&s!==actors[0]).map(s=>s.bet));
      if(actors[0].bet>=otherMax)return finishBetting(t,now);
      t.target=otherMax;
    }
    const next=after(t,last).find(s=>able(s)&&s.pending);
    if(next){
      t.turn=next.id; t.step++;t.deadline=now+CLOCK;
      return;
    }
    if(t.street===3||actors.length<=1)return finishBetting(t,now);
    drawStreet(t);
    last=t.button;t.target=0;t.minRaise=BB;
    for(const s of t.seats){
      s.bet=0;s.pending=able(s);s.acted=-1;
      if(able(s))s.label='';
    }
  }
}
function options(t:Table,s:Seat) {
  const cap=s.bet+s.chips;
  const call=Math.min(s.chips,Math.max(0,t.target-s.bet));
  const opponent=t.seats.some(p=>p!==s&&able(p));
  if(!t.standardRaises){
    const max=t.target+below(cap-t.target),min=t.target+5;
    return {call,full:min,min,max,canRaise:min<=max&&opponent,allIn:max===cap,locked:false,shortOnly:false};
  }
  // A player who has already acted must face a full raise, possibly from several short all-ins.
  const locked=s.acted>=0&&t.target-s.acted<t.minRaise;
  const full=t.target+t.minRaise;
  const canRaise=cap>t.target&&opponent&&!locked;
  return {call,full,min:Math.min(full,cap),max:cap,canRaise,allIn:true,
    locked:locked&&opponent&&cap>t.target,shortOnly:canRaise&&cap<full};
}
function play(t:Table,p:Seat,type:string,amount:number,now:number,auto=false){
  const opt=options(t,p);
  if(type!=='fold'&&type!=='call'){
    check(type==='raise'&&opt.canRaise,opt.locked?'对方全下不足一次完整加注，只能跟注或弃牌':'现在不能加注');
    check(Number.isSafeInteger(amount)&&amount>=opt.min&&amount<=opt.max,
      opt.shortOnly?'筹码不足，只有全下可以加注':'本轮最低到 '+opt.min+'，最高到 '+opt.max);
    check((amount-opt.min)%5===0||(opt.allIn&&amount===opt.max),'请从最低额起按 5 递增，或选择全下');
  }
  p.pending=false;
  if(type==='fold'){
    p.folded=true;p.label='弃牌';
  }else if(type==='call'){
    pay(p,opt.call);p.label=opt.call===0?'过牌':p.chips?'跟注 '+opt.call:'全下 '+p.bet;
  }else{
    const inc=amount-t.target;
    const first=t.target===0;
    if(inc>=t.minRaise)t.minRaise=inc;
    t.target=amount;
    pay(p,amount-p.bet);
    p.label=(p.chips?(first?'下注 ':'加到 '):'全下 ')+amount;
    for(const s of t.seats)if(s!==p&&able(s)&&s.bet<t.target)s.pending=true;
  }
  p.acted=t.target;
  log(t,p.name+(auto?' 超时自动':' ')+p.label);
  advance(t,p.id,now);
}
export function tick(t:Table,now:number){
  if(!t.turn){
    // No automatic first hand. Legacy rooms wait for explicit opt-in between hands.
    if(!t.timedRounds||!t.hand)return false;
    if(!ready(t,now)){
      if(!t.nextAt)return false;
      t.nextAt=0;return true;
    }
    if(!t.nextAt){t.nextAt=now+HAND_INTERVAL;return true}
    if(now<t.nextAt)return false;
    deal(t,now);
    return true;
  }
  if(now<t.deadline)return false;
  if(t.vote){log(t,'选择超时，发一次');settle(t,now);return true}
  const p=t.seats.find(s=>s.id===t.turn)!;
  play(t,p,p.bet===t.target?'call':'fold',0,now,true);
  return true;
}
export function apply(t:Table,a:Input,now:number) {
  const s=t.seats.find(p=>p.key===a.key);
  if(!s&&a.type==='join'){sit(t,a,now);return true}
  check(s,'座位已失效，请重新入桌');
  if(a.op!==undefined){
    check(typeof a.op==='string'&&/^[a-f0-9]{40}$/.test(a.op),'请求标识无效');
    if(s.lastOp===a.op)return false;
  }
  if(a.type==='poll'||a.type==='join'){
    if(now-s.seen<12000)return false;
    s.seen=now;return true;
  }
  // Clients attach a monotonically increasing deal number. A delayed confirmation
  // must not act on the next hand, even when a new session also begins at hand 1.
  if(a.dealId!==undefined&&a.type!=='chat')
    check(a.dealId===(t.dealId??t.hand),'已进入下一手，请重新确认');
  s.seen=now;
  if(a.type==='runVote'){
    const vote=t.vote;
    check(vote&&a.step===t.step&&now<t.deadline&&vote.ids.includes(s.id),'当前无法选择发牌次数');
    check(typeof a.twice==='boolean'&&!vote.yes.includes(s.id),'选择已提交');
    if(!a.twice){log(t,'按一次发牌');settle(t,now)}
    else {
      vote.yes.push(s.id);
      if(vote.yes.length===2){log(t,'双方同意发两次');settle(t,now,true)}
    }
  }else if(a.type==='show'||a.type==='showFold'){
    check(a.id===undefined&&t.hand>0&&s.cards.length===2&&a.step===t.step,'牌局已变化，请重新确认');
    if(a.type==='showFold'){
      check(a.op&&a.handId===t.hand&&t.turn&&s.folded,'只有本手已经弃牌的玩家可以中途亮牌');
    }else check(!t.turn,'本手尚未结算');
    check(!s.shown&&!(t.reveal&&live(s)),'底牌已经公开');
    s.shown=true;
    log(t,s.name+(t.turn?' 弃牌后自愿亮牌':' 选择亮牌'));
  }else if(['selfRefill','cancelRefill','selfReturn','cancelReturn'].includes(a.type)){
    check(a.op&&a.id===undefined,'只能操作自己的筹码');
    check(a.refillSeq===(s.refillSeq??0)&&a.handId===t.hand&&a.during===!!t.turn,'状态已更新，请重新确认');
    if(a.type==='cancelRefill'){
      check(t.turn&&s.queuedRefill,'没有待补筹码');
      delete s.queuedRefill;
    }else if(a.type==='cancelReturn'){
      check(t.turn&&s.queuedReturn,'没有待退筹码');
      delete s.queuedReturn;
    }else if(a.type==='selfReturn'){
      check(!s.queuedRefill&&!s.queuedReturn,'请先取消已经安排的补码或退码');
      const amount=a.amount??0;
      // Split pots may leave a stack that is not a multiple of five.
      check(Number.isSafeInteger(amount)&&amount>0&&amount<=s.chips,'退码数量不能超过可用余额');
      check(canBuild(amount)||(!t.turn&&amount===s.chips),'按 5 的倍数退码，零头可在手牌结束后全部退回');
      if(t.turn)s.queuedReturn=amount;
      else{
        returnChips(t,s,amount);
        if(t.nextAt&&!ready(t,now))t.nextAt=0;
      }
    }else{
      const amount=a.amount??0;
      check(canBuild(amount)&&amount<=START,'请选择 5 至 5,000 之间能用筹码拼出的数量');
      check(s.chips>=0||s.chips+amount>0,'请补码至余额为正数，或结算离桌');
      check(!s.queuedRefill&&!s.queuedReturn,'请先取消已经安排的补码或退码');
      if(t.turn&&s.chips>=0)s.queuedRefill=amount;
      else{
        credit(t,s,amount);
        if(!t.turn&&t.hand&&t.timedRounds&&!t.nextAt&&ready(t,now))t.nextAt=now+HAND_INTERVAL;
      }
    }
    s.refillSeq=(s.refillSeq??0)+1;
  }else if(['refill','approve','reject'].includes(a.type)){
    throw new GameError('补码由本人确认，请在本手结束后更新页面');
  }else if(a.type==='chat'){
    const body=text(a.body,100);
    check(body,'消息不能为空');
    if(a.mid&&s.lastMessage===a.mid)return false;
    check(now-s.lastChat>450,'发得太快了');
    s.lastChat=now;s.lastMessage=text(a.mid||'',40);log(t,body,s.name);
  }else if(a.type==='claim'){
    check(t.seats.every(p=>p.id!==t.host||now-p.seen>=60_000),'房主仍在线');
    for(const p of t.seats)if(p.kickBy){delete p.kickBy;p.kickSeq=(p.kickSeq??0)+1}
    t.host=s.id;log(t,s.name+' 接任房主');
  }else if(a.type==='kick'||a.type==='cancelKick'){
    check(s.id===t.host&&a.op,'只有房主可以移除玩家');
    const target=t.seats.find(p=>p.id===a.id);
    check(target&&target!==s,'请选择其他在座玩家');
    check(a.handId===t.hand&&a.during===!!t.turn&&a.kickSeq===(target.kickSeq??0),'牌桌状态已变化，请重新确认');
    if(a.type==='cancelKick'){
      check(t.turn&&target.kickBy===s.id,'没有待移除的玩家');
      delete target.kickBy;
    }else if(t.turn){
      check(!target.kickBy,'已安排本手结束后移除');
      target.kickBy=s.id;
    }else{
      depart(t,target,now,true);
      if(t.nextAt&&!ready(t,now))t.nextAt=0;
    }
    target.kickSeq=(target.kickSeq??0)+1;
  }else if(a.type==='leave'||a.type==='remove'||a.type==='settleExit'){
    if(a.type==='settleExit'){
      check(s.chips<0&&(!t.turn||!s.cards.length)&&a.handId===t.hand&&a.refillSeq===(s.refillSeq??0)&&a.id===undefined,'余额已变化，请重新确认');
    }else check(!t.turn,'请等这手结束后再离桌');
    const target=a.type==='remove'?t.seats.find(p=>p.id===a.id):s;
    check(target&&(target===s||(s.id===t.host&&!online(target,now))),'只能移除离线的座位');
    depart(t,target,now,target!==s);
  }else {
    check(a.step===t.step,'牌局有变化，请重新操作');
    if(a.type==='schedule'){
      check(s.id===t.host&&!t.turn,'只有房主可以在两手之间调整发牌方式');
      check(typeof a.timedRounds==='boolean','请选择发牌方式');
      t.timedRounds=a.timedRounds;t.step++;
      t.nextAt=t.timedRounds&&t.hand&&ready(t,now)?now+HAND_INTERVAL:0;
      log(t,t.timedRounds?'已开启庄家发牌，15 秒后自动发下一手':'已切换为房主手动发牌');
    }else if(a.type==='deal'||a.type==='reset'){
      const owner=a.type==='deal'?starter(t,now):t.host;
      check(s.id===owner,owner===t.host?'只有房主可以发牌':'请等待本手发牌人操作');
      if(a.type==='reset'){
        check(!t.seats.some(p=>p.chips<0),'仍有负码玩家，不能重置结算记录');
        check(!t.turn&&t.hand>0&&t.seats.filter(p=>p.chips>0).length<2,'本场还没有结束');
        t.previous=scores(t);
        t.departed=[];t.tracked=true;t.incomplete=false;
        for(const p of t.seats){p.chips=START;p.refills=0;p.added=0;p.returned=0;p.refillSeq=(p.refillSeq??0)+1;delete p.queuedRefill;delete p.queuedReturn}
        t.hand=0;
        log(t,'新一场开始，每人 5,000 虚拟筹码');
      }
      deal(t,now);
    }else{
      check(t.turn===s.id,'还没轮到你');
      play(t,s,a.type,a.amount??0,now);
    }
  }
  if(a.op)s.lastOp=a.op;
  return true;
}
export function view(t:Table,key:string,now:number){
  const me=t.seats.find(p=>p.key===key);
  check(me,'座位已失效，请重新入桌');
  const {code,host,hand,button,sb,bb,board,street,turn,step,deadline,result,lines,ended}=t;
  const nextTurn=turn>0?pendingAfter(t,turn)?.id??0:0;
  return {code,host,hand,button,sb,bb,board,street,turn,step,deadline,result,lines,ended,now,
    nextTurn,dealId:t.dealId??hand,
    blinds:turn&&!t.newBlinds?'20 / 40':'25 / 50',standardRaises:!turn||!!t.standardRaises,
    sevenTwo:!turn?t.sevenTwo:undefined,starter:starter(t,now),
    vote:t.vote?{eligible:t.vote.ids.includes(me.id),sent:t.vote.yes.includes(me.id)}:undefined,
    second:t.second,runResults:t.runResults,finalists:turn?undefined:t.finalists,
    scores:scores(t),previous:t.previous,partial:!t.tracked||!!t.incomplete,
    timedRounds:t.timedRounds===true,nextAt:t.nextAt??0,
    me:me.id,queuedRefill:me.queuedRefill??0,queuedReturn:me.queuedReturn??0,refillSeq:me.refillSeq??0,target:t.target,pot:turn?t.seats.reduce((v,p)=>v+p.paid,0):t.total,
    claim:t.seats.every(p=>p.id!==t.host||now-p.seen>=60_000),
    legal:me.id===turn?options(t,me):null,
    seats:t.seats.map((p,i)=>{
      const own=p.id===me.id,shown=!!p.shown||(!turn&&t.reveal&&live(p)),show=own||shown;
      return {id:p.id,shown,seatNo:p.seatNo??i+1,name:p.name,icon:p.icon,chips:p.chips,bet:p.bet,paid:p.paid,folded:p.folded,
        kickSeq:me.id===host?(p.kickSeq??0):undefined,pendingKick:me.id===host&&p.kickBy===host,
        label:p.label,won:p.won,online:online(p,now),playing:!!p.cards.length,
        cards:show?p.cards:[],handName:p.handName||(!t.second&&own&&live(p)&&board.length>=3?evaluate7([...p.cards,...board])?.name||'':'')};
    })
  }
}
export type View=ReturnType<typeof view>;
