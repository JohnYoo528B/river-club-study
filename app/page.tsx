"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { BookOpen, Dices, UsersRound, CirclePlus, Hash, Coins, X, Spade, LoaderCircle, ChevronLeft, ShieldAlert, ArrowUpRight } from "lucide-react";
import type { View, Input } from "@/lib/game";
import { observe, type Observation } from "@/lib/countdown";
import {Sheet} from './sheet';
import {Avatar, TableScreen} from "./table";

const names=['栗子','橘子','花卷','可乐','鱼丸','麦芽','二饼','芝麻','泡芙','桃酥','麻薯','年糕','豆包','薄荷','团子','阿福'];
function randomName(){return names[Math.floor(Math.random()*names.length)]+(Math.floor(Math.random()*90)+10)}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(20)),v=>v.toString(16).padStart(2,'0')).join('')}
function read(k:string){try{return localStorage.getItem('river.'+k)||''}catch{return ''}}
function save(k:string,v:string){try{if(v)localStorage.setItem('river.'+k,v);else localStorage.removeItem('river.'+k)}catch{}}
function useUrl(code=''){
  const url=new URL(location.href); url.search=code?'?r='+code:'';url.hash='';
  history.replaceState(history.state,'',url.toString());
}
export type Action=Omit<Input,'key'>;
type Session={code:string,key:string};
type Reply={v:number,table:View,error?:string,left?:boolean};
class ApiError extends Error{constructor(msg:string,public status:number,public expired=false){super(msg)}}
async function once(body:Input,delay:number):Promise<Reply|null>{
  const ctl=new AbortController();
  const timer=setTimeout(()=>ctl.abort(),delay);
  try{
    const r=await fetch('/api/table',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',signal:ctl.signal});
    if(r.status===204)return null;
    if(!r.headers.get('content-type')?.includes('application/json')){
      throw new ApiError(r.status===403?'网络入口拒绝了请求，座位已保留':'连接暂时中断',r.status);
    }
    const reply=await r.json() as Reply;
    if(!r.ok||reply.error)throw new ApiError(reply.error||'请稍后重试',r.status,
      (r.status===403&&reply.error==='座位已失效，请重新入桌')||(r.status===404&&reply.error==='房间不存在或已过期'));
    return reply;
  }catch(e){if(e instanceof ApiError)throw e;throw new ApiError('连接不畅，请检查网络后重试',0)}
  finally{clearTimeout(timer)}
}
async function api(body:Input,delay=5000):Promise<Reply|null>{
  // Retry only reads or commands that are idempotent for this exact seat and step.
  const safe=['poll','join','call','fold','raise','deal','schedule','chat','selfRefill','cancelRefill','selfReturn','cancelReturn','kick','cancelKick','runVote','showFold'].includes(body.type);
  for(let i=0;;i++){
    try{return await once(body,i?Math.max(delay,6500):delay)}
    catch(e){
      if(!safe||i>=1||!(e instanceof ApiError)||![0,408,409,500,502,503,504].includes(e.status)||!navigator.onLine)throw e;
      await new Promise(resolve=>setTimeout(resolve,180+Math.random()*210));
    }
  }
}

function RiskNotice({accept}:{accept:()=>void}){
  const [declined,setDeclined]=useState(false);
  const box=useRef<HTMLElement>(null);
  useEffect(()=>{
    box.current?.focus({preventScroll:true});
  },[declined]);
  return <div className="shade risk-shade">
    <section className="sheet risk" role="alertdialog" aria-modal="true" aria-labelledby="risk-title" aria-describedby="risk-info"
      tabIndex={-1} ref={box} onKeyDown={e=>{
        if(e.key==='Escape'){e.preventDefault();setDeclined(true)}
        if(e.key==='Tab'){
          const controls=box.current?.querySelectorAll<HTMLElement>('button,a');
          if(!controls?.length)return;
          const first=controls[0],last=controls[controls.length-1];
          if((e.shiftKey&&(e.target===first||e.target===box.current))||(!e.shiftKey&&e.target===last)){
            e.preventDefault();(e.shiftKey?last:first).focus();
          }
        }
      }}>
      <div className="risk-label"><ShieldAlert size={19}/> 使用前须知</div>
      <h2 id="risk-title">{declined?'你尚未进入牌桌':'严禁任何形式的赌博'}</h2>
      <div id="risk-info">
        {declined?<p>已停止进入，不会创建、加入或恢复房间。你可以关闭此页，或重新阅读风险提示。</p>:<>
          <p>本演示仅供成年人学习与研究。请勿组织、参与或协助线上、线下赌博。</p>
          <p><b>筹码只用于模拟。</b>不得与钱款、红包或实物挂钩，禁止买卖、兑付和场外结算。</p>
          <p>请使用虚构昵称，勿填写个人信息或公开分享房间链接。</p>
        </>}
      </div>
      <a href="/notice.html" target="_blank" rel="noreferrer noopener">查看完整使用声明与数据说明 <ArrowUpRight size={16}/></a>
      {declined?<button className="btn secondary" onClick={()=>setDeclined(false)}>重新查看风险提示</button>:<>
        <button className="btn primary" onClick={accept}>我已满 18 岁，了解并同意</button>
        <button className="decline" onClick={()=>setDeclined(true)}>暂不进入</button>
      </>}
    </section>
  </div>
}

export default function Page(){
  const [accepted,accept]=useState(false);
  const [name,setName]=useState('');
  const [icon,setIcon]=useState(0);
  const [code,setCode]=useState('');
  const [mode,setMode]=useState<'home'|'join'|'invite'>('home');
  const [recent,setRecent]=useState('');
  const [help,setHelp]=useState(false);
  const [busy,setBusy]=useState(false);
  const [offline,setOffline]=useState(false);
  const syncNow=useRef<()=>void>(()=>{});
  const [message,setMessage]=useState('');
  const [state,setState]=useState<(View&{instant?:boolean})|null>(null);
  const [session,setSession]=useState<Session|null>(null);
  const ref=useRef<Session|null>(null);
  const latest=useRef<Observation|undefined>(undefined);
  const lastSync=useRef(0);
  const guard=useRef(false);
  const initialized=useRef(false);
  const msgTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const toast=useCallback((s:string)=>{
    setMessage(s);
    if(msgTimer.current)clearTimeout(msgTimer.current);
    msgTimer.current=setTimeout(()=>setMessage(''),3200);
  },[]);
  const update=useCallback((reply:Reply|null,who:Session,recovery=false)=>{
    if(ref.current!==who)return;
    const at=performance.now();
    const observation=reply&&observe(latest.current,reply.v,at,reply.table);
    if(reply&&!observation)return;
    setOffline(false);
    const instant=recovery||document.hidden||(lastSync.current>0&&at-lastSync.current>4600);
    lastSync.current=at;
    if(!reply||!observation)return;
    latest.current=observation;
    setState({...reply.table,now:observation.now,instant});
  },[]);
  const home=useCallback((forget=false)=>{
    const c=ref.current?.code;
    if(c&&forget){save('seat.'+c,''); if(read('recent')===c)save('recent','')}
    ref.current=null;latest.current=undefined;lastSync.current=0;setState(null);setSession(null);setCode('');setMode('home');
    setRecent(read('recent'));setOffline(false);useUrl();
  },[]);
  async function enter(join:boolean,room=code,restore=false){
    if(!accepted||guard.current)return;
    if(join&&!/^[2-9A-HJ-NP-Z]{8}$/.test(room))return toast('请输入 8 位房间号');
    guard.current=true;setBusy(true);
    const key=(join?(read('seat.'+room)||read('pending.'+room)):'')||token();
    if(join)save('pending.'+room,key);
    try{
      const reply=await api({type:restore?'poll':join?'join':'create',code:room,key,name:name.trim()||randomName(),icon,timedRounds:join?undefined:true},join?5000:14000);
      if(!reply)return;
      const t=reply.table,p=t.seats.find(s=>s.id===t.me)!;
      const next={code:t.code,key};
      save('seat.'+t.code,key);save('recent',t.code);save('name',p.name);save('icon',String(p.icon));setName(p.name);setIcon(p.icon);
      save('pending.'+t.code,'');
      ref.current=next;latest.current=undefined;setSession(next);update(reply,next,restore);useUrl(t.code);
    }catch(e){
      if(e instanceof ApiError&&e.expired){
        save('pending.'+room,'');
        save('seat.'+room,'');if(read('recent')===room){save('recent','');setRecent('')}
      }
      toast((e as Error).message);
    }finally{guard.current=false;setBusy(false)}
  }
  useEffect(()=>{
    if(!accepted||initialized.current)return;initialized.current=true;
    setName(read('name')||randomName());setIcon(Number(read('icon')||'0')%8);setRecent(read('recent'));
    const r=(new URL(location.href).searchParams.get('r')||'').toUpperCase();
    if(/^[2-9A-HJ-NP-Z]{8}$/.test(r)){
      setMode('invite');setCode(r);
      if(read('seat.'+r))void enter(true,r,true);
    }
  },[accepted]);
  useEffect(()=>{
    if(!session)return;
    let stopped=false,requesting=false,failures=0,timer:ReturnType<typeof setTimeout>,generation=0;
    const refresh=async(force=false)=>{
      if(stopped||(!force&&requesting))return;
      const current=++generation;
      clearTimeout(timer);
      requesting=true;
      try{
        const reply=await once({...session,type:'poll',since:force?undefined:latest.current?.v},failures?5500:3400);
        if(!stopped&&current===generation){update(reply,session,force||failures>0);failures=0}
      }catch(e){
        if(stopped||current!==generation)return;
        if(e instanceof ApiError&&e.expired){stopped=true;home(true);toast(e.message);return}
        failures++;
        if(failures>=2||!navigator.onLine)setOffline(true);
      }finally{
        if(!stopped&&current===generation){
          requesting=false;
          const wait=document.hidden?9000:failures?Math.min(4200,260*2**Math.min(failures-1,5)):790;
          timer=setTimeout(()=>refresh(),wait+Math.random()*140);
        }
      }
    };
    let lastWake=0;
    const wake=()=>{if(!document.hidden&&Date.now()-lastWake>400){lastWake=Date.now();void refresh(true)}};
    const down=()=>setOffline(true);
    syncNow.current=wake;
    timer=setTimeout(()=>refresh(),420);
    window.addEventListener('online',wake);window.addEventListener('offline',down);
    window.addEventListener('pageshow',wake);document.addEventListener('visibilitychange',wake);
    return ()=>{stopped=true;clearTimeout(timer);window.removeEventListener('online',wake);window.removeEventListener('offline',down);
      window.removeEventListener('pageshow',wake);document.removeEventListener('visibilitychange',wake);syncNow.current=()=>{}};
  },[session,home,toast,update]);
  // Wake the server at the shared deadline. Concurrent requests still compete
  // for just one revision, and ordinary polling recovers delayed background tabs.
  const nextAt=state?.nextAt;
  const serverTime=state?.now;
  useEffect(()=>{
    if(!session||!nextAt||!serverTime)return;
    const timer=setTimeout(async()=>{
      if(document.hidden||ref.current!==session)return;
      try{update(await api({...session,type:'poll',since:latest.current?.v},6200),session)}
      catch{/* the next regular poll will handle reconnects */}
    },Math.max(0,nextAt-serverTime+15));
    return ()=>clearTimeout(timer);
  },[nextAt,serverTime,session,update]);
  async function send(a:Action){
    if(!session||!state||guard.current)return false;
    guard.current=true;setBusy(true);
    try{
      const reply=await api({...a,...session,step:state.step,dealId:state.dealId,op:token()});
      if(ref.current!==session)return false;
      if(reply?.left)home(true);else update(reply,session);
      return true;
    }catch(e){
      if(ref.current!==session)return false;
      toast((e as Error).message);
      if(e instanceof ApiError&&(e.status===0||e.status>=500))setOffline(true);
      syncNow.current();
      return false;
    }finally{guard.current=false;setBusy(false)}
  }
  function submit(e:FormEvent){e.preventDefault();void enter(mode!=='home')}
  const join=mode!=='home';
  return <>
  {state?<TableScreen instant={!!state.instant} t={state} send={send} help={()=>setHelp(true)} home={()=>home()} busy={busy} offline={offline} reconnect={()=>syncNow.current()} toast={toast}/>:
    <main className="landing" inert={!accepted} aria-hidden={!accepted}>
      <header className="bar">
        <div className="wordmark"><img width="35" height="35" src="/favicon.svg" alt=""/>River Club</div>
        <button className="quiet rule" onClick={()=>setHelp(true)}><BookOpen size={18}/>玩法说明</button>
      </header>
      <div className="lobby">
        <section className="poster" aria-label="河岸牌桌">
          <img src="/king.svg" alt="戴王冠的黑猫国王扑克牌和彩色筹码" className="hero" fetchPriority="high"/>
          <div className="logoTitle"><span>♦</span><h1>河岸牌桌</h1><span>♦</span></div>
          <div className="slogan">TEXAS HOLD’EM</div>
        </section>
        <form key={mode} className="entry" onSubmit={submit}>
          {join?<div className="inviteTitle">
            <button type="button" className="round" aria-label="返回首页" onClick={()=>home()}><ChevronLeft size={21}/></button>
            <h2>{mode==='invite'?'加入测试房间':'加入牌桌'}</h2>
          </div>:<div className="spec">
            <span><UsersRound/>2–8 人</span><b/><span><Coins/>5,000 筹码</span><b/><span><Spade/>盲注 25 / 50</span>
          </div>}
          {mode==='invite'&&<p className="roomtag">房间号 <strong>{code}</strong></p>}
          {mode==='join'&&<label className="field codefield"><Hash/><input aria-label="房间号" placeholder="输入 8 位房间号" autoCapitalize="characters" autoComplete="off" value={code} onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8))}/></label>}
          <div className="nameLabel"><label htmlFor="player">你的昵称</label></div>
          <div className="field">
            <button type="button" aria-label="换个头像" className="avatarbtn" onClick={()=>setIcon((icon+1)%8)}><Avatar key={icon} i={icon}/></button>
            <input id="player" autoComplete="off" maxLength={10} placeholder="输入昵称" value={name} onFocus={e=>e.target.select()} onChange={e=>setName(e.target.value)}/>
            <button type="button" aria-label="随机昵称和头像" className="dice" onClick={()=>{setName(randomName());setIcon((icon+1)%8)}}><Dices size={23}/></button>
          </div>
          <a href="/notice.html" target="_blank" rel="noopener noreferrer" className="study-notice">
            <strong>学习研究演示 · 严禁任何形式的赌博</strong>
            <span>筹码不可兑换，禁止场外结算　<b>查看声明 ›</b></span>
          </a>
          <button className="btn primary" type="submit" disabled={busy}>{busy?<LoaderCircle className="spin"/>:join?<UsersRound/>:<CirclePlus/>}{busy?'连接中…':join?'入座':'创建牌桌'}</button>
          {!join&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>setMode('join')}><Hash size={19}/>输入房号加入</button>}
          {!join&&recent&&<button type="button" className="resume" onClick={()=>enter(true,recent,true)}>回到牌桌 {recent}</button>}
        </form>
      </div>
      <footer>开源研究版 · 仅限成年人参与测试</footer>
    </main>}
    {!accepted&&<RiskNotice accept={()=>accept(true)}/>}
    {help&&<Sheet title="玩法说明" close={()=>setHelp(false)}>
      <article className="rules">
        <h3>本机学习与研究演示</h3><p>项目反对、不支持、不鼓励、不认可任何形式的赌博。禁止线上、线下赌博和一切变相兑付。仅限成年人测试。<a href="/notice.html" rel="noopener noreferrer" target="_blank">使用声明与数据说明</a></p>
        <h3>测试房间</h3><p>用虚构昵称创建牌桌。可以复制邀请链接在另一独立浏览器窗口测试。支持 2 至 8 人，建议 6–8 人。房主点击「开始发牌」，中途加入者从下一手开始。</p>
        <h3>固定座位与轮庄</h3><p>所有人从左上角的 1 号位开始顺时针排座。绿色「我」代表你的座位，点底牌可以放大。每手结束后，刚才的庄家可立即发下一手，其他人等 15 秒自动发牌。在线且有筹码的玩家少于两人时停等。房主可在两手之间通过牌桌管理切换为手动发牌。</p>
        <h3>小盲 25，大盲 50</h3><p>只下了盲注时最低加到 100，翻牌后每轮首次下注至少 50。输入的是自己本轮要到的总额，已投部分自动扣除。按钮上的「+」表示往输入框里累加，选好后再确认。</p>
        <h3>跟注与加注</h3><p>跟注只补到当前最高注，余额不足时用剩余筹码全下。最低加注总额等于当前最高注加上本轮最近一次完整下注或加注的增量。大盲 50，有人加到 150，增量是 100。即使再有人跟到 150，下一人最低仍是 250。如果你已经投了 50，跟注只需再投 100，加到 250 则再投 200。底池大小不决定最低加注。</p>
        <p>本演示从最低额起按 5 递增，允许全下时使用全部零头。已行动的人面对不足一次完整加注的累计增量时不能再加注。半池和一池按跟注后的底池计算，再从最低额起向下取到合法刻度。不可用或重复的快捷选项会置灰。</p>
        <h3>不同花色 7–2 独赢</h3><p>其余人弃牌或摊牌独赢都算。赢家自动亮牌，本手拿到牌的每位对手另付 50，弃牌也计入。分池不奖，有边池或发两次时须独赢全部底池，整手只奖一次。余额为负的玩家暂停入局，可补到正数从下一手参加，或结算离桌。其余玩家正常继续。</p>
        <h3>每人 5,000 虚拟筹码</h3><p>点「补码 / 退码 / 结算」可调整自己的虚拟筹码。参与本手时可预约并取消，本手结算后执行，余额不足则整笔取消。两手之间可退回全部，保留座位，补码后可继续。补退码不改变净输赢。筹码不可购买、提现或兑换。</p>
        <h3>移除玩家</h3><p>房主在「牌桌管理」可移除其他玩家。手牌进行中会等本手结算后再移除，在此之前可取消。离桌玩家的记录保留，仍可通过邀请链接重新加入。</p>
        <h3>行动顺序与亮牌</h3><p>金色为当前行动位，蓝色为本轮下一位。加注后按新顺序更新。行动限时 60 秒，超时自动过牌，不能过牌时自动弃牌。弃牌后可以点「亮手牌」，确认后全桌都能看到两张底牌，本手内无法收回。亮牌不会重新入局，也不改变行动顺序。</p>
        <h3>全下发两次</h3><p>河牌前只剩两家争夺底池，至少一人全下，且双方无法继续下注时可选。双方在 15 秒内都同意才发两次，否则发一次。已翻公共牌保留，从同一副剩余牌依次补齐 A、B 两组。退回未跟注部分后，每个底池各分一半，余 1 归 A。每组独立比牌，平分余数从庄家左侧起顺时针分给赢家。</p><h3>从大到小</h3><p>从七张牌中选最强的五张。皇家同花顺、同花顺、四条、葫芦、同花、顺子、三条、两对、一对、高牌。同等牌力平分，部分玩家全下时自动拆分边池。</p>
        <h3>断线与离桌</h3><p>在原浏览器重新打开同一链接可恢复座位。房主离线满 60 秒后，其他人可在「牌桌管理」接任。房间最后一次写入后约 24 小时失效，过期记录分批清理。不要公开邀请链接或输入个人信息。</p>
      </article>
    </Sheet>}
    {message&&<div className="toast" role="status">{message}<button aria-label="关闭提示" onClick={()=>setMessage('')}><X size={16}/></button></div>}
  </>;
}
