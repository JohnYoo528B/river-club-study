"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BookOpen, Check, Coins, Copy, Crown, History, House, Link2, LogOut, Menu, MessageCircle, Send, Share2, Spade, Trophy, UserPlus } from "lucide-react";
import type { View, Card } from "@/lib/game";
import { useTableMotion } from './motion';
import { useCountdown } from './countdown';
import { amountControls, readAmount } from '../lib/wager';
import { Sheet } from './sheet';
import type { Action } from "./page";
import { canBuild } from '../lib/chips.mjs';

type Player=View['seats'][number];
type Send=(a:Action)=>Promise<boolean>;
type Props={t:View,instant:boolean,send:Send,busy:boolean,offline:boolean,reconnect:()=>void,help:()=>void,home:()=>void,toast:(s:string)=>void};
const format=(v:number)=>v.toLocaleString('en-US');
const faces=['#ffcd68','#ee936f','#90cceb','#95dca2','#e9accc','#bda4f5','#ffd5a7','#87dace'];
const fur=['#162931','#fff0d9','#ba582e','#626b79','#ffd080','#191e27','#fff6e3','#de7529'];
export function Avatar({i}:{i:number}){
  const ink=[0,3,5].includes(i)?'#ffdd80':'#222b31';
  return <svg className="avatar" viewBox="0 0 48 48" aria-hidden="true">
    <circle cx="24" cy="24" r="24" fill={faces[i]}/>
    <path d="M6 27Q6 21 9 19L8 8L19 14Q24 12 29 14L40 8L39 19Q43 23 42 29C41 44 8 46 6 27" fill={fur[i]}/>
    <path d="M11 13L15 16L11 18M37 13L33 16L37 18" fill="#e9927a"/>
    {i%3===2&&<path d="M19 14L20 18M24 14V20M29 14L28 18" stroke="#843f27" strokeWidth="2" strokeLinecap="round"/>}
    {i%4===1?<path fill="#223038" d="M8 21H40L38 28Q32 34 26 27L25 24H23L22 27Q16 34 10 28Z"/>:<path d="M17 23V27M31 23V27" stroke={ink} strokeWidth="3" strokeLinecap="round"/>}
    <path d="M21 30L24 33L27 30Z" fill="#eb8e7a"/><path d="M24 33Q22 36 20 34M24 33Q26 36 28 34" fill="none" stroke={ink} strokeWidth="1.3" strokeLinecap="round"/>
    <path d="M4 29L12 30M5 34L12 33M36 30L44 29M36 33L43 34" stroke={ink} strokeWidth="1.1"/>
  </svg>
}
function PlayingCard({card}:{card?:Card}){
  if(!card)return <div className="card empty"/>;
  const suit=({h:'♥',d:'♦',s:'♠',c:'♣'} as Record<string,string>)[card.suit];
  return <div className={'card '+('hd'.includes(card.suit)?'red':'')}><b>{card.rank===10?'10':'--23456789TJQKA'[card.rank]}</b><i>{suit}</i></div>
}
function Pair({p}:{p:Player}){
  return <div className={p.folded&&p.shown?'pair folded-show':'pair'}>{p.cards.length?p.cards.map((c,i)=><PlayingCard key={i} card={c}/>):p.playing&&!p.folded?<><div className="back"/><div className="back"/></>:null}</div>
}
function position(t:View,p:Player){
  if(p.chips<0)return '暂停入局';
  if(!p.playing)return !t.hand?(p.id===t.host?'房主':'已入座'):!p.chips?'本场出局':'等待下手';
  if(!t.turn&&p.won)return '赢 '+format(p.won);
  if(p.folded)return p.shown?'弃牌亮出':'已弃牌';
  if(!t.turn&&p.handName)return p.handName;
  if(!p.chips)return '全下 '+format(p.paid);
  return p.label.replace(/^小盲 |^大盲 /,'');
}
function roleLabel(t:View,p:Player){
  if(!p.playing)return '';
  if(p.id===t.button)return p.id===t.sb?'庄/小盲':'庄';
  return p.id===t.sb?'小盲':p.id===t.bb?'大盲':'';
}
function Seat({t,p,slot,seconds,zoom}:{t:View,p:Player,slot:number,seconds:number,zoom:()=>void}){
  const active=p.id===t.turn, next=p.id===t.nextTurn, own=p.id===t.me;
  const role=roleLabel(t,p);
  const info=position(t,p);
  const live=p.playing&&!p.folded;
  return <div data-seat={slot} data-player={p.id} aria-current={active?'step':undefined} className={'seat slot'+slot+(own?' mine':'')+(active?' active':next?' on-deck':'')+(p.folded?' folded':'')+(p.shown?' exposed':'')+(p.won?' winner':'')+(p.chips<0?' paused':'')+(live?' live':'')+(!t.turn&&live?' finalist':'')}>
    <div className="seat-head">{p.cards.length?
      own?<button aria-label="放大我的底牌" onClick={zoom}><Pair p={p}/></button>:<Pair p={p}/>:
      <><Avatar i={p.icon}/><Pair p={p}/></>}
    </div>
    <div className="plate">
      <div className="identity"><i>{slot}</i><span>{p.name}</span>{own&&<strong>我</strong>}</div>
      <b>{format(p.chips)}</b>
      {active&&<span key={t.step} className="turn-meter" aria-hidden="true" style={{transform:'scaleX('+Math.min(1,seconds/60)+')'}}/>}
    </div>
    <div className="seat-notes">
      {role&&<span className={'role '+(p.id===t.button?'button':p.id===t.sb?'small':'big')}>{role}</span>}
      {p.won>0?<em className="win-tag"><Trophy size={12}/>获胜</em>:
        <em>{active?seconds+'秒':next?'下一位':p.folded&&p.shown?'已弃':!t.turn&&live?'摊牌':!p.online?'离线':info}</em>}
    </div>
  </div>
}
function Raise({t,send,close,busy}:SheetProps){
  const l=t.legal!;
  const me=t.seats.find(s=>s.id===t.me)!;
  const {steps,at,index,valid,shift,fraction}=amountControls(l);
  const [raw,setRaw]=useState(String(l.min));
  const [invalid,mark]=useState(false);
  function change(n:number){mark(false);setRaw(String(n))}
  const amount=Number(raw);
  const ok=!invalid&&valid(amount);
  const only=l.min===l.max;
  const extra=amount-me.bet;
  const pot=t.pot+l.call;
  const full=l.full??l.min;
  const increment=full-t.target;
  const large=l.max>=100000||t.target>=100000;
  const presets=[
    {label:'最小',value:l.min},
    {label:'半池',value:fraction(t.target+pot/2)},
    {label:'一池',value:fraction(t.target+pot)},
    {label:l.allIn?'全下':'最大',value:l.max}
  ];
  const hint=invalid?'请输入不超过 12 位的整数':amount<l.min?'最低为 '+format(l.min):amount>l.max?'最高为 '+format(l.max):!ok?'从 '+format(l.min)+' 起，每次递增 5':'';
  const confirm=async()=>{
    if(!ok||busy)return;
    if(await send({type:'raise',amount}))close();
  };
  return <Sheet title={only?'确认全下':t.target?'加注到':'下注'} close={close}>
    <div className="raise">
      <div className={'wager-context'+(large?' large-figures':'')}>
        <span>当前注额<b>{format(t.target)}</b></span>
        <span>我本轮已投<b>{format(me.bet)}</b></span>
        <span>本次再投<b>{ok?format(extra):'—'}</b></span>
      </div>
      <p className="limit" id="amount-rule">
        {l.shortOnly?'完整加注需到 '+format(full)+'，余额只够全下':
          only?'本轮只有全下能达到最低额':
          t.target?<><span>现注 {format(t.target)} ＋ 增量 {format(increment)}</span> ＝ <b>最低 {format(l.min)}</b></>:
          <>本轮首注 · 最低 <b>{format(l.min)}</b></>}
      </p>
      {!only&&<>
        <div className={'measure'+(raw.length>=7?' long-number':'')+(raw.length>8?' wide-number':'')}>
          <button aria-label="减 5" disabled={amount<=l.min} onClick={()=>change(shift(amount,-1))}>−5</button>
          <input aria-label="本轮总额" aria-invalid={!ok} aria-describedby="amount-rule" inputMode="numeric" autoComplete="off" enterKeyHint="done" value={raw}
            placeholder={String(l.min)} onFocus={e=>e.target.select()} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
            onChange={e=>{
              const value=readAmount(e.target.value);
              mark(value===null);setRaw(value??'');
            }}/>
          <button aria-label="加 5 点" disabled={amount>=l.max} onClick={()=>change(shift(amount,1))}>+5</button>
        </div>
        <p className="wager-help" aria-live="polite">{hint?<span role="alert">{hint}</span>:'输入本轮总额 · 每次微调 5'}</p>
        <input aria-label="调整数额" type="range" min={0} max={steps} step={1} aria-valuetext={'本轮总额 '+at(index(amount))} value={index(amount)} onChange={e=>change(at(Number(e.target.value)))}/>
        <div className="wager-grid increments" aria-label="在输入金额上增加">
          {[50,100,500,1000].map(delta=>{
            const value=(ok?amount:l.min)+delta;
            return <button key={delta} disabled={!ok||!valid(value)} onClick={()=>change(value)}>+{delta}</button>
          })}
        </div>
        <div className={'wager-grid presets'+(large?' large-figures':'')} aria-label="设置本轮总额">
          {presets.map(({label,value},i)=>{
            const unavailable=value===null||presets.slice(0,i).some(p=>p.value===value);
            return <button key={label} aria-label={label} aria-description={unavailable?'当前不可用':'本轮总额 '+format(value!)} disabled={unavailable} aria-pressed={!unavailable&&ok&&value===amount}
              onClick={()=>value!==null&&change(value)}>{label}<b>{unavailable?'—':format(value!)}</b></button>
          })}
        </div>
      </>}
      <button className="btn primary" disabled={!ok||busy} onClick={confirm}>
        {!ok?'请检查总额':(amount===l.max&&l.allIn?'确认全下':t.target?'确认加到':'确认下注')+' '+format(amount)}
      </button>
    </div>
  </Sheet>
}
function Chat({t,send,close,busy,history,onRead}:{t:View,send:Send,close:()=>void,busy:boolean,history:boolean,onRead:(id:number)=>void}){
  const [body,setBody]=useState('');
  const [all,setAll]=useState(history);
  const bottom=useRef<HTMLDivElement>(null);
  const follow=useRef(true);
  const [unread,mark]=useState(false);
  const lastChat=t.lines.filter(l=>l.who).at(-1)?.id;
  const scrollEnd=()=>{
    const list=bottom.current;
    follow.current=true;
    if(list)list.scrollTop=list.scrollHeight;
    mark(false);
    if(lastChat)onRead(lastChat);
  };
  const switchTab=(next:boolean)=>{follow.current=true;setAll(next);scrollEnd()};
  const lines=t.lines.filter(l=>all||l.who);
  const last=lines.at(-1)?.id;
  useLayoutEffect(()=>{if(follow.current)scrollEnd();else mark(true)},[last,all]);
  const edited=useRef(0);
  const post=async(value:string,draft=false)=>{
    const version=edited.current;
    if(!value.trim()||!await send({type:'chat',body:value,mid:Date.now().toString(36)}))return;
    if(draft&&version===edited.current)setBody('');
    scrollEnd();
  };
  return <Sheet title="牌桌消息" close={close}>
    <div className="tabs">
      <button aria-pressed={!all} className={!all?'current':''} onClick={()=>switchTab(false)}>聊天</button>
      <button aria-pressed={all} className={all?'current':''} onClick={()=>switchTab(true)}>全部记录</button>
      {unread&&<button className="jump-new" onClick={scrollEnd}>新消息 ↓</button>}
    </div>
    <div className="chat-scroll">
    <div ref={bottom} className="lines" role="log" aria-label={all?'全部记录':'聊天消息列表'} tabIndex={0} key={all?1:0} onScroll={e=>{
      const list=e.currentTarget;
      follow.current=list.scrollHeight-list.clientHeight-list.scrollTop<28;
      if(follow.current){mark(false);if(lastChat)onRead(lastChat)}
    }}>
      {!lines.length&&<p className="empty-msg">跟同桌打个招呼吧</p>}
      {lines.map(l=><p key={l.id} className={l.who?'bubble':'event'}>{l.who&&<b>{l.who}</b>}{l.body}</p>)}
    </div>
    </div>
    <div className="quick smiles">{['好牌！','到你啦','稍等一下','再来一手'].map(v=><button disabled={busy} key={v} onClick={()=>post(v)}>{v}</button>)}</div>
    <form className="post" onSubmit={e=>{e.preventDefault();void post(body,true)}}><input aria-label="聊天消息" value={body} placeholder="说点什么…" maxLength={100} onChange={e=>{edited.current++;setBody(e.target.value)}}/><button aria-label="发送" disabled={!body.trim()||busy}><Send size={20}/></button></form>
  </Sheet>
}
function Invite({code,close,toast}:{code:string,close:()=>void,toast:(s:string)=>void}){
  const url=location.origin+location.pathname+'?r='+code;
  const [copied,setCopied]=useState(false);
  const field=useRef<HTMLInputElement>(null);
  async function copy(){
    try{await navigator.clipboard.writeText(url);setCopied(true)}
    catch{
      field.current?.focus();field.current?.select();field.current?.setSelectionRange(0,url.length);
      try{if(document.execCommand('copy')){setCopied(true);return}}catch{}
      toast('长按复制，仅限受邀测试者使用');
    }
  }
  return <Sheet title="邀请好友" close={close}><div className="invitation">
    <p>房间号</p><b>{code}</b><p>链接只供受邀成年人研究测试。请勿公开转发，严禁赌博、兑付或抽成。</p>
    <label><Link2 size={19}/><input ref={field} aria-label="邀请链接" readOnly value={url} onFocus={e=>e.target.select()}/></label>
    <button className="btn primary" onClick={copy}>{copied?<Check/>:<Copy/>}{copied?'链接已复制':'复制邀请链接'}</button>
    {typeof navigator.share==='function'&&<button className="btn secondary" onClick={()=>navigator.share({title:'河岸牌桌 · 仅供学习研究，严禁赌博',url}).catch(()=>{})}><Share2/>分享测试链接</button>}
  </div></Sheet>
}
type SheetProps={t:View,send:Send,busy:boolean,close:()=>void};
function ReturnChips({t,send,busy,close}:SheetProps){
  const [raw,change]=useState('');
  const [review,setReview]=useState(false);
  const balance=t.seats.find(p=>p.id===t.me)!.chips;
  const n=Number(raw);
  const valid=n>0&&n<=balance&&(canBuild(n)||(!t.turn&&n===balance));
  const intent={type:'selfReturn',amount:n,refillSeq:t.refillSeq,handId:t.hand,during:!!t.turn};
  if(review&&valid)return <div className="confirm-action">
    <strong>{t.turn?'本手结束后退回':'退回'} {format(n)} 虚拟筹码？</strong>
    <p>{t.turn?'先按本手结果结算，余额不足时自动取消。':n===balance?'退完后保留座位，补码后再参与发牌。':'退码后剩余 '+format(balance-n)+'，净输赢不变。'}</p>
    <div className="quick"><button disabled={busy} onClick={()=>setReview(false)}>返回修改</button>
      <button className="accept" disabled={busy} onClick={async()=>{if(await send(intent))close()}}>确认退码</button></div>
  </div>
  return <>
    <p>可退 <b>{format(balance)}</b> · {t.turn?'本手结算后执行，可提前取消。余额不足时整笔取消。':'退码不改变净输赢。零头可随全部余额一起退回。'}</p>
    <div className="quick">{[500,1000,2000,...(t.turn?[5000]:[])].map(x=><button key={x} disabled={x>balance} onClick={()=>change(String(x))}>{x}</button>)}
      {!t.turn&&<button disabled={!balance} onClick={()=>change(String(balance))}>全部</button>}</div>
    <div className="post"><input aria-label="退码数量" placeholder="输入 5 的倍数" inputMode="numeric" onFocus={e=>e.target.select()} value={raw} onChange={e=>{if(/^\d{0,12}$/.test(e.target.value))change(e.target.value)}}/>
      <button disabled={busy||!valid} onClick={()=>setReview(true)}>{t.turn?'预约退码':'退回筹码'}</button></div>
    {raw&&!valid&&<p role="alert">{n>balance?'不能超过可退余额':'请输入正数，按 5 的倍数退码'}</p>}
  </>
}
function Scores({t,send,busy,close}:SheetProps){
  const [exitDebt,askExit]=useState(false);
  const [raw,change]=useState('5000');
  const [prev,setPrev]=useState(false);
  const [returning,setReturning]=useState(false);
  const intent={refillSeq:t.refillSeq,handId:t.hand,during:!!t.turn};
  const n=Number(raw);
  const rows=(prev?t.previous:t.scores)??[];
  const detailed=rows.some(p=>[p.added,p.returned??0,p.stack,p.delta].some(v=>String(v).length>5)
    ||p.delta>=10000||[...p.name].length>6);
  const queued=t.queuedReturn||t.queuedRefill;
  const kind=t.queuedReturn?'退码':'补码';
  const balance=t.seats.find(p=>p.id===t.me)!.chips;
  const paused=balance<0;
  return <Sheet title="虚拟筹码结算" close={close}>
    <div className="scores">
      {t.previous&&<div className="quick"><button onClick={()=>setPrev(false)}>当前场</button><button onClick={()=>setPrev(true)}>上一场</button></div>}
      <p>{prev?'上一场记录':t.turn?'本手进行中，变动统计到上一手':'已计入刚结束的一手'} · 每人初始 5,000</p>
      <p className="score-notice">仅供算法验证，负码不产生债务，严禁以记录收付款。<a href="/notice.html" rel="noopener noreferrer" target="_blank">查看声明</a></p>
      {!prev&&t.partial&&<p>旧房间缺少升级前的离桌记录，仅供参考。</p>}
      <div className={'score-list'+(detailed?' detailed':'')} role="table" aria-label={prev?'上一场虚拟筹码':'当前场虚拟筹码'} tabIndex={0}>
        <div className="srow" role="row">
          {['玩家','补码','退码','余额','净变动'].map(label=><span role="columnheader" key={label}>{label}</span>)}
        </div>
        {rows.map(p=><div className={'srow'+(!prev&&p.id===t.me?' mine':'')} key={p.id} role="row">
          <span role="rowheader">{p.name}{p.left?'（离桌）':''}</span>
          <span role="cell" data-label="补码">{p.added}</span>
          <span role="cell" data-label="退码">{p.returned??0}</span>
          <span role="cell" data-label="余额">{p.stack}</span>
          <b role="cell" data-label="净变动">{p.delta>0?'+':''}{p.delta}</b>
        </div>)}
      </div>
      {!prev&&(queued?<><p>本手结算后{kind} {format(queued)}，结算前可取消。</p>
        <button className="btn secondary" disabled={busy} onClick={()=>send({type:t.queuedReturn?'cancelReturn':'cancelRefill',...intent})}>取消{kind}</button></>:<>
        {!paused&&<div className="tabs chip-tabs">{['补码','退码'].map((name,i)=><button key={name} disabled={busy} className={returning===!!i?'current':''} aria-pressed={returning===!!i} onClick={()=>setReturning(!!i)}>{name}</button>)}</div>}
        {returning&&!paused?<ReturnChips key={[t.hand,!!t.turn,t.refillSeq,balance].join('-')} t={t} send={send} busy={busy} close={close}/>:<>
          {paused?<p className="paused-note">你已暂停入局，余额 {balance}。至少补 {5*(Math.floor(-balance/5)+1)} 即可从下一手参加，也可保留记录并离桌。</p>:<p>自主补码 · 5 至 5,000，按筹码面额组合。{t.turn?'本手结算后到账，可提前取消。':'确认后立即到账。'}</p>}
          <div className="quick">{[500,1000,2000,5000].map(x=><button key={x} onClick={()=>change(String(x))}>{x}</button>)}</div>
          <div className="post"><input aria-label="补码数量" inputMode="numeric" onFocus={e=>e.target.select()} value={raw} onChange={e=>change(/^\d{0,5}$/.test(e.target.value)?e.target.value:'')}/>
            <button disabled={busy||!canBuild(n)||n>5000||paused&&balance+n<=0} onClick={async()=>{if(await send({type:'selfRefill',amount:n,...intent})){change('');if(paused)close()}}}>{paused?'补码继续':t.turn?'本手后补码':'确认补码'}</button></div>
          {paused&&(exitDebt?<div className="confirm-action"><p>结算余额 {balance} 并释放座位？本场记录会保留。</p><div className="quick">
            <button disabled={busy} onClick={()=>askExit(false)}>取消</button>
            <button className="remove-player" disabled={busy} onClick={()=>send({type:'settleExit',...intent})}>确认结算离桌</button>
          </div></div>:<button className="btn secondary settle-exit" disabled={busy} onClick={()=>askExit(true)}>结算离桌</button>)}
        </>}
      </>)}
    </div>
  </Sheet>
}
function People({t,send,busy,close}:SheetProps){
  const [choice,choose]=useState<{id:number,handId:number,during:boolean,kickSeq:number}|null>(null);
  const target=t.seats.find(p=>p.id===choice?.id);
  const host=t.host===t.me;
  if(choice&&target&&host){
    const stale=choice.handId!==t.hand||choice.during!==!!t.turn||choice.kickSeq!==target.kickSeq;
    return <div className="confirm-action">
      <strong>{choice.during?'本手结束后移除':'移除'} {target.seatNo} 号位 · {target.name}？</strong>
      <p>{stale?'牌桌状态已变化，请返回重新选择。':choice.during?'玩家可以打完本手。结算后保留记录并释放座位，生效前可取消。':'确认后立即释放座位，保留结算记录。对方仍可通过链接重新加入。'}</p>
      <div className="quick"><button disabled={busy} onClick={()=>choose(null)}>取消</button><button className="remove-player" disabled={busy||stale} onClick={async()=>{if(await send({type:'kick',...choice}))close()}}>确认移除</button></div>
    </div>
  }
  return <div className="people">{t.seats.map(p=><div key={p.id}>
    <Avatar i={p.icon}/><b>{t.host===p.id&&<Crown size={16} aria-label="房主"/>}{p.seatNo} · {p.name}{p.id===t.me?'（我）':''}</b>
    <strong>{format(p.chips)}</strong><span>{p.online?'在线':'离线'}</span>
    {host&&p.id!==t.me&&(p.pendingKick?
      <button disabled={busy} onClick={()=>send({type:'cancelKick',id:p.id,kickSeq:p.kickSeq,handId:t.hand,during:!!t.turn})}>取消移除</button>:
      <button disabled={busy||p.kickSeq===undefined} onClick={()=>choose({id:p.id,kickSeq:p.kickSeq??0,handId:t.hand,during:!!t.turn})}>移除</button>)}
  </div>)}</div>
}
type Finalists=NonNullable<View['finalists']>;
function ResultBanner({winners,open}:{winners:Finalists,open:()=>void}){
  const first=winners[0];
  return <button className="win-banner" onClick={open}>
    <Trophy size={24}/>
    <span className="win-names">
      {winners.length===1?<><strong>{first.seatNo} 号 · {first.name}</strong><b>赢得 {format(first.won)}</b></>:
        winners.length===2?winners.map(p=><strong key={p.id}>{p.seatNo} 号 · {p.name}<b>{format(p.won)}</b></strong>):
        <span className="in-hand">赢家{winners.map(p=><i key={p.id} className="gold">{p.seatNo}</i>)}</span>}
    </span>
    <small>详情 ›</small>
  </button>
}
function Outcome({t,players,close,log}:{t:View,players:Finalists,close:()=>void,log:()=>void}){
  return <Sheet title={'第 '+t.hand+' 手 · 最后在场 '+players.length+' 人'} close={close}>
    <div className="outcome">
      {[...players].sort((a,b)=>b.won-a.won).map(p=><div key={p.id} className={p.won?'paid-out':''}>
        <span>{p.won>0&&<Trophy size={17}/>}{p.seatNo} 号 · {p.name}{p.id===t.me?'（我）':''}
          {p.handName&&<small>{p.handName}</small>}</span>
        <b>{p.won?'赢得 '+format(p.won):'未分得底池'}</b>
      </div>)}
      {t.runResults?.map(line=><p key={line}>{line}</p>)}
      {t.sevenTwo&&<p>异色 7–2 额外奖励　+{format(t.sevenTwo.total)}</p>}
      <p>赢得的筹码为分得的底池，包含自己已投入的部分。</p>
      <button className="btn secondary" onClick={log}><History size={17}/>查看牌局记录</button>
    </div>
  </Sheet>
}
type Panel='invite'|'chat'|'log'|'options'|'raise'|'hand'|'reset'|'scores'|'reveal'|'outcome'|'';
export function TableScreen({t,instant,send,busy,offline,reconnect,home,help,toast}:Props){
  const root=useTableMotion(t,offline,instant);
  const [enterFromLobby]=useState(!instant);
  const deal=t.dealId??t.hand;
  const [selection,select]=useState({name:'' as Panel,deal,step:t.step});
  const setPanel=(name:Panel)=>select({name,deal,step:t.step});
  // A new hand may reuse number 1. Do not render even a single frame of its cards in an old dialog.
  const scoped=['raise','hand','reset','reveal','outcome'].includes(selection.name);
  const panel=(scoped&&selection.deal!==deal)||(selection.name==='raise'&&selection.step!==t.step)?'':selection.name;
  const [read,setRead]=useState(0);
  const [exitChoice,confirmExit]=useState<{panel:typeof selection,deal:number}|null>(null);
  const exit=exitChoice?.panel===selection&&exitChoice.deal===deal;
  // A previous panel may still be waiting on a request when another is opened.
  const close=()=>select(current=>current===selection?{name:'',deal,step:t.step}:current);
  const chat=t.lines.filter(l=>l.who).at(-1);
  const active=t.turn===t.me;
  useEffect(()=>{if(t.vote?.eligible&&!t.vote.sent)setPanel('')},[t.vote?.eligible,t.vote?.sent]);
  const countdown=useCountdown(t.turn?t.deadline:t.timedRounds?t.nextAt:t.ended?t.ended+2600:0,t.now);
  const seconds=t.turn?countdown:0;
  // An old server may still be finishing a request without numbered seats.
  const players=t.seats.map((p,i)=>({...p,seatNo:p.seatNo??i+1}));
  const me=players.find(p=>p.id===t.me)!;
  const host=t.me===t.host;
  const reset=t.hand>0&&!t.turn&&!players.some(p=>p.chips<0)&&players.filter(p=>p.chips>0).length<2;
  const ready=t.seats.filter(p=>p.online&&(reset||p.chips>0)).length>=2;
  const nextWait=t.timedRounds?0:countdown;
  const count=t.timedRounds?countdown:0;
  const nextText=!t.nextAt?'等待足够的玩家':count?count+' 秒后自动发牌':'正在发牌…';
  const actor=players.find(p=>p.id===t.turn);
  const next=players.find(p=>p.id===t.nextTurn);
  const mayReveal=me.folded&&!me.shown&&me.cards.length===2&&!!t.turn;
  const first=!t.hand;
  const inHand:Finalists=(!t.turn&&t.finalists)||players.filter(p=>p.playing&&!p.folded);
  const winners=inHand.filter(p=>p.won>0);
  const finished=!first&&!t.turn&&winners.length>0;
  const openResult=()=>setPanel(finished?'outcome':'log');
  const l=t.legal;
  const last=t.lines.at(-1);
  return <main className={enterFromLobby?'play from-lobby':'play'} ref={root}>
    <header className="bar">
      <button className="round" aria-label="牌桌管理" onClick={()=>setPanel('options')}><Menu size={21}/></button>
      <button className="tableNo" onClick={()=>setPanel('invite')}>
        {first?<><span>房间 {t.code}</span><small>{t.seats.length} / 8 人　盲注 {t.blinds}</small></>:<>
          <span className="in-hand">{t.turn?'在场':inHand.length>6?'终局':'最终在场'}{inHand.map(p=><i key={p.id} className={p.won?'gold':''} aria-label={p.seatNo+'号 '+p.name}>{p.seatNo}</i>)}</span>
          <small>房间 {t.code} · {t.blinds}</small>
        </>}
      </button>
      <button className="quiet invite" onClick={()=>setPanel('invite')}><UserPlus size={18}/>邀请</button>
    </header>
    {offline&&<button className="disconnected" onClick={reconnect}>正在重连 · 点此立即同步</button>}
    <section className="arena">
      <div className="felt"><div className="felt-logo">River Club</div></div>
      <div className="flight-layer" aria-hidden="true"/>
      {Array.from({length:8},(_,i)=>{
        const no=i+1;
        const p=players.find(s=>s.seatNo===no);
        return p?<Seat key={p.id} t={t} seconds={seconds} p={p} slot={no} zoom={()=>setPanel('hand')}/>:
          <button key={'empty-'+no} className={'vacant slot'+no} aria-label={'空位 '+no+'，邀请好友'} onClick={()=>setPanel('invite')}>{no}</button>;
      })}
      {first?<div className="center welcome">
        <img src="/king.svg" alt=""/>
        <h2>{ready?'好友已入座':'等待好友入座'}</h2>
        <p>{ready?(host?'人齐后就可以发牌了':'等待房主发牌'):'至少 2 人即可开局'}</p>
        <button onClick={()=>setPanel('invite')}><Link2 size={17}/>邀请好友</button>
      </div>:<div className={t.second?"center double-board":"center"}>
        {t.sevenTwo?<button className="bounty" onClick={()=>setPanel('log')}>异色 7–2 · {t.sevenTwo.count} × 50 · +{t.sevenTwo.total}</button>:<div className={'stage'+(t.hand>=100||t.target>=10000?' concise':'')}>
          <span className="hand-no" aria-label={'第 '+t.hand+' 手'}>{t.hand}</span>
          <span>{t.vote?'全下 · 选发牌次数':t.second?'发两次':t.turn?['翻牌前','翻牌','转牌','河牌'][t.street]:'本手结束'}</span>
          {t.turn>0&&t.target>0&&<span>现注 {format(t.target)}</span>}
        </div>}
        <div className="pot"><Coins size={19}/>底池 <b>{format(t.pot)}</b></div>
        <div className="board">{[0,1,2,3,4].map(i=><PlayingCard key={deal+'-'+i+'-'+(t.board[i]?.rank||0)} card={t.board[i]}/>)}</div>
        {t.second&&<><div className="board"><>{t.second.map((c,i)=><PlayingCard key={i} card={c}/>)}</></div>
          <button className="run-result" onClick={openResult}>{t.runResults?.map(line=><span key={line}>{line}</span>)}</button></>}
        {t.second?null:t.vote?<div className="target">双方同意才发两次 · {seconds} 秒</div>:!t.turn?<button className="result" onClick={openResult}><Trophy size={16}/><span>{finished?winners.length===1?winners[0].seatNo+' 号获胜'+(winners[0].handName?' · '+winners[0].handName:''):winners.length+' 人分得底池':t.result.join('，')}</span></button>:
        <div className="turn-order" role="status">
          <span className={'turn-now'+(seconds<=10?' urgent':'')}><b>{active?'轮到你':actor?.seatNo+' 号行动'}</b><time aria-live="off">{seconds}s</time></span>
          {next?<span className="turn-next">{next.id===t.me?'下位是你':'下位 '+next.seatNo+' 号'}</span>:t.nextTurn===0?<span className="turn-last">本轮末位</span>:null}
        </div>}
      </div>}
    </section>
    <section className="console">
      {finished?<ResultBanner winners={winners} open={openResult}/>:<div className={'mine-info'+(me.chips>=100000||me.bet>=100000?' concise':'')}>
        <strong>我 · {me.seatNo} 号<span>位</span></strong>
        <span>筹码 {format(me.chips)}</span>
        {me.playing&&<span>本轮 {format(me.bet)}</span>}
        {me.playing&&!me.folded&&me.handName&&<b>{me.handName}</b>}
      </div>}
      <div className="activity">
        <button className="quiet points-open" onClick={()=>setPanel('scores')}>补码 / 退码 / 结算{t.queuedRefill||t.queuedReturn?' •':''}</button>
        {(mayReveal||(!t.turn&&me.playing&&!me.shown))&&<button className="quiet show-hand" disabled={busy||offline} onClick={()=>mayReveal?setPanel('reveal'):send({type:'show'})}>亮手牌</button>}
        <button className="preview" onClick={()=>setPanel(chat?'chat':'log')}>{chat?<><b>{chat.who}</b> {chat.body}</>:last?.body}</button>
        <button className="round" aria-label="牌局记录" onClick={()=>setPanel('log')}><History size={20}/></button>
        <button className="round chat" aria-label="桌内聊天" onClick={()=>setPanel('chat')}><MessageCircle size={20}/>{chat&&chat.id>read&&chat.who!==me.name&&<i/>}</button>
      </div>
      {me.chips<0?<button className="btn secondary paused-cta" onClick={()=>setPanel('scores')}>已暂停 · 补码或结算离桌</button>:t.vote?(t.vote.eligible&&!t.vote.sent?<div className="run-actions">
        <button className="btn secondary" disabled={busy||offline} onClick={()=>send({type:'runVote',twice:false})}>发一次</button>
        <button className="btn primary" disabled={busy||offline} onClick={()=>send({type:'runVote',twice:true})}>发两次 · {seconds} 秒</button>
      </div>:<div className="waiting">{t.vote.sent?'已同意，等待对方':'等待两家选择'} · {seconds} 秒</div>):l?<div className="actions">
        <button className="btn fold" disabled={busy||offline} onClick={()=>send({type:'fold'})}>弃牌</button>
        <button className={'btn secondary'+(l.call>=10000||l.call===me.chips?' large-amount':'')} disabled={busy||offline} onClick={()=>send({type:'call'})}>{l.call?(l.call===me.chips?'全下跟注':'跟注'):'过牌'}{l.call>0&&<small>{format(l.call)}</small>}</button>
        <button className="btn primary raise-open" disabled={!l.canRaise||busy||offline} onClick={()=>setPanel('raise')}>
          {l.locked?'不可再加':l.min===l.max&&l.canRaise&&l.allIn?'全下':l.canRaise&&l.min>=10000?(t.target?'最低加到':'最低下注'):t.target?'加注':'下注'}
          {l.canRaise&&<small>{l.min===l.max||l.min>=10000?'':'最低 '}{format(l.min)}</small>}
        </button>
      </div>:!t.turn&&!first&&!reset&&t.timedRounds&&ready?
        t.me===(t.starter??t.button)?<button className="btn primary deal-next" disabled={busy||offline} onClick={()=>send({type:'deal'})}>
          <Spade size={19} fill="currentColor"/>发下一手 <small>{nextText}</small>
        </button>:<div className="waiting timed">{nextText}</div>:
      t.claim?<button className="btn primary" onClick={()=>send({type:'claim'})}>接任房主</button>:
      !t.turn&&(host||(!reset&&t.me===t.starter))?<button className="btn primary" disabled={busy||offline||(ready&&nextWait>0)} onClick={()=>!ready?setPanel('invite'):reset?setPanel('reset'):send({type:'deal'})}>
        {ready?<Spade fill="currentColor" size={19}/>:<UserPlus/>}
        {!ready?'邀请好友入座':first?'开始发牌':nextWait>0?'下一手 · '+nextWait+' 秒':reset?'重新开场':'发下一手'}
      </button>:<div className={'waiting'+(next?.id===t.me?' up-next':'')}>{!t.turn?reset?'本场结束，等待房主重新开场':!first&&t.timedRounds?'等待至少两名有筹码的玩家在线':'等待房主发牌':!me.playing?'下一手自动入局':me.folded?(me.shown?'已弃牌 · 已向全桌亮牌':'已弃牌，等待下一手'):(next?.id===t.me?'下一个是你 · ':'')+'等待 '+actor?.name+' 行动'}</div>}
    </section>
    {panel==='invite'&&<Invite code={t.code} close={close} toast={toast}/>}
    {panel==='outcome'&&finished&&<Outcome t={t} players={inHand} close={close} log={()=>setPanel('log')}/>}
    {panel==='reveal'&&mayReveal&&<Sheet title="向全桌亮手牌？" close={close}>
      <div className="zoom-hand"><Pair p={me}/></div>
      <div className="confirm-action">
        <p>所有人都会看到这两张牌，包括仍在行动的玩家。亮牌后无法收回，你仍处于弃牌状态。</p>
        <div className="quick"><button disabled={busy} onClick={close}>取消</button>
          <button className="accept" disabled={busy||offline} onClick={async()=>{if(await send({type:'showFold',handId:t.hand}))close()}}>确认亮牌</button>
        </div>
      </div>
    </Sheet>}
    {panel==='scores'&&<Scores t={t} send={send} close={close} busy={busy||offline}/>}
    {panel==='reset'&&<Sheet title="重新开场" close={close}>
      <div className="invitation">
        <p>这会把所有座位的虚拟筹码重置为 5,000 并发第一手。当前余额将被覆盖。</p>
        <button className="btn secondary" onClick={close}>保留当前牌桌</button>
        <button className="btn secondary" disabled={!reset||busy||offline} onClick={async()=>{if(await send({type:'reset'}))close()}}>确认重置并发牌</button>
      </div>
    </Sheet>}
    {panel==='hand'&&me.cards.length>0&&<Sheet title={me.seatNo+' 号位 · 我的底牌'} close={close}>
      <button className="zoom-hand" onClick={close} aria-label="收起底牌"><Pair key={deal} p={me}/></button>
      <p className="zoom-caption">{me.folded?'已弃牌':me.handName||'等待公共牌'}{active?' · 轮到你了，剩余 '+seconds+' 秒':''}</p>
    </Sheet>}
    {(panel==='chat'||panel==='log')&&<Chat history={panel==='log'} t={t} send={send} busy={busy} close={close} onRead={setRead}/>}
    {panel==='raise'&&l&&<Raise key={t.step} t={t} close={close} send={send} busy={busy||offline}/>}
    {panel==='options'&&<Sheet title="牌桌管理" close={close}>
      <People t={t} send={send} busy={busy||offline} close={close}/>
      <div className="menu">
        {host&&<button disabled={busy||!!t.turn||offline} onClick={async()=>{if(await send({type:'schedule',timedRounds:!t.timedRounds}))close()}}><History/>{t.turn?'手牌结束后可切换发牌方式':t.timedRounds?'关闭自动发牌，改由房主发牌':'开启庄家发牌和 15 秒倒计时'}</button>}
        <button onClick={()=>{close();help()}}><BookOpen/>玩法说明</button>
        <button onClick={home}><House/>回首页并保留座位</button>
        <button disabled={busy||offline||!!t.turn} onClick={()=>exit?send({type:'leave'}):confirmExit({panel:selection,deal})}><LogOut/>{t.turn?'本手结束后可离桌':exit?'确认离桌并放弃本场筹码':'离开牌桌'}</button>
      </div>
    </Sheet>}
  </main>
}
