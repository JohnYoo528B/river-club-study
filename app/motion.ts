"use client"
import {useLayoutEffect,useRef} from 'react'
import type {View} from '@/lib/game'
import {cues,dealTiming,frame,type Cue,type Frame} from '@/lib/motion'

const reduced='(prefers-reduced-motion: reduce)'
const enter='cubic-bezier(.2,.78,.24,1)'
const glide='cubic-bezier(.32,.08,.21,1)'
type Point={x:number,y:number}
type Run=(el:Element|null,id:string,frames:Keyframe[],ms:number,delay?:number,easing?:string,remove?:boolean)=>void

function animateTable(root:HTMLElement,events:Cue[],run:Run){
  const layer=root.querySelector<HTMLElement>('.flight-layer')
  if(!layer)return
  const seat=(id:number)=>root.querySelector<HTMLElement>('[data-player="'+id+'"]')
  const pot=root.querySelector('.pot svg')
  // Capture geometry before appending any sprites. A timer or a chat poll reads no layout.
  const box=layer.getBoundingClientRect()
  if(!box.width||!box.height)return
  const center=(el:Element):Point=>{
    const r=el.getBoundingClientRect()
    return {x:r.left+r.width/2-box.left,y:r.top+r.height/2-box.top}
  }
  const origin={x:box.width/2,y:box.height/2}
  const dealer=events.find(e=>e.kind==='deal')
  const positions=dealer?.order.map(id=>Array.from(seat(id)?.querySelectorAll('.seat-head .pair > *')??[],el=>({
    el,point:center(el),w:(el as HTMLElement).offsetWidth,h:(el as HTMLElement).offsetHeight
  })))
  const transfers=new Map<number,Point>()
  for(const e of events){
    const ids=e.kind==='pay'?[e.id]:e.kind==='finish'&&e.winners.length<=2?e.winners:[]
    for(const id of ids){
      const el=seat(id)?.querySelector('.plate b')
      if(el)transfers.set(id,center(el))
    }
  }
  const pool=transfers.size&&pot?center(pot):null
  const point=(p:Point)=>'translate3d('+p.x+'px,'+p.y+'px,0) translate(-50%,-50%)'
  const sprite=(classes:string)=>{
    const node=document.createElement('i')
    node.className=classes
    layer.appendChild(node)
    return node
  }
  function disc(a:Point,b:Point,delay:number){
    const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2-10}
    run(sprite('flow-chip'),'token',[
      {transform:point(a)+' scale(.65)',opacity:0},
      {opacity:.98,offset:.16},
      {transform:point(mid)+' scale(1)',offset:.5},
      {opacity:.94,offset:.84},
      {transform:point(b)+' scale(.55)',opacity:0}
    ],240,delay,glide,true)
  }
  const rise=(el:Element|null,id:string,y=4,ms=187,delay=0)=>
    run(el,id,[{opacity:.46,transform:'translate3d(0,'+y+'px,0)'},{opacity:1,transform:'none'}],ms,delay)
  const flip=(el:Element,id:string,delay:number)=>run(el,id,[
    {opacity:0,transform:'perspective(450px) translate3d(0,-4px,0) rotateY(-82deg)'},
    {opacity:1,offset:.35},
    {transform:'perspective(450px) translate3d(0,0,0) rotateY(0deg)',opacity:1}
  ],234,delay,enter)
  if(positions){
    // The overlay contains unmarked backs only. Real faces never leave their seats.
    for(let pass=0;pass<2;pass++)positions.forEach((pair,i)=>{
      const dest=pair[pass]
      if(!dest)return
      const {delay,flight,settle}=dealTiming(positions.length,i+pass*positions.length)
      const back=sprite('back in-flight')
      const mid={x:origin.x*.42+dest.point.x*.58,y:origin.y*.42+dest.point.y*.58-9}
      const face=dest.el.classList.contains('card')
      const tilt=face?0:pass?8:-8
      const scale=face?Math.min(1,19/dest.w):1
      back.style.width=dest.w+'px'
      back.style.height=dest.h+'px'
      run(back,'deal',[
        {transform:point(origin)+' scale('+(.64*scale)+') rotate(-19deg)',opacity:0},
        {opacity:1,offset:.12},
        {transform:point(mid)+' scale('+(.91*scale)+') rotate(-6deg)',offset:.54},
        {opacity:1,offset:.86},
        {transform:point(dest.point)+' scale('+(face ? .85 : 1)+') rotate('+tilt+'deg)',opacity:0}
      ],flight,delay,glide,true)
      run(dest.el,'land',face?[
        {opacity:0,transform:'perspective(400px) rotateY(62deg)'},
        {opacity:1,transform:'perspective(400px) rotateY(0deg)'}
      ]:[{opacity:0},{opacity:1}],settle,delay+flight-41)
    })
    rise(root.querySelector('.turn-order'),'turn')
    return
  }

  const boards=root.querySelectorAll('.board')
  const revealing=events.some(e=>e.kind==='board')
  const finish=events.some(e=>e.kind==='finish')
  let endOfCards=0
  for(const e of events){
    switch(e.kind){
      case 'board':{
        const cards=boards[e.row]?.children
        if(!cards)break
        for(let i=e.from;i<e.to;i++){
          const delay=(i-e.from)*44+e.row*112
          if(cards[i])flip(cards[i],'board',delay)
          endOfCards=Math.max(endOfCards,delay+210)
        }
        break
      }
      case 'expose':
        seat(e.id)?.querySelectorAll('.seat-head .card').forEach((c,i)=>flip(c,'show',i*48))
        endOfCards=Math.max(endOfCards,208)
        break
      case 'fold':{
        const target=seat(e.id)?.querySelector('.seat-head')
        if(target)run(target,'fold',[{transform:'translateY(-2px)',opacity:.16},{transform:'none',opacity:.66}],170)
        break
      }
      case 'join':
        rise(seat(e.id)?.querySelector('.plate')??null,'join')
        break
      case 'pay':{
        const start=transfers.get(e.id)
        if(pool&&start)disc(start,pool,0)
        if(!revealing)run(root.querySelector('.pot b'),'pool',[
          {transform:'scale(1)'},{transform:'scale(1.075)',offset:.35},{transform:'scale(1)'}
        ],180,130)
        break
      }
      case 'turn':{
        const plate=seat(e.id)?.querySelector('.plate')
        if(plate)run(plate,'turn',[
          {transform:'scale(.97)'},{transform:'scale(1.025)',offset:.56},{transform:'scale(1)'}
        ],220)
        rise(root.querySelector('.turn-order'),'turn',3,154)
        const buttons=root.querySelectorAll('.actions .btn')
        buttons.forEach((b,i)=>rise(b,'controls',4,165,i*18))
        break
      }
      case 'vote':
        rise(root.querySelector('.run-actions, .waiting'),'vote')
        break
    }
  }
  if(finish){
    // The numbers, buttons and all deadlines are already live. Only decorate the new result.
    const delay=Math.max(0,endOfCards-95)
    if(pool)for(const dest of transfers.values())disc(pool,dest,delay)
    rise(root.querySelector('.win-banner'),'result',6,255,delay)
    rise(root.querySelector('.result, .run-result'),'result',3,204,delay)
  }
}

export function useTableMotion(t:View,offline:boolean,instant:boolean){
  const root=useRef<HTMLElement>(null)
  const last=useRef<Frame|undefined>(undefined)
  const animations=useRef(new Map<Animation,Element|null>())
  const cancel=useRef(()=>{})
  useLayoutEffect(()=>{
    const active=animations.current
    function stop(){
      for(const [animation,sprite] of active){
        animation.onfinish=null
        animation.oncancel=null
        animation.cancel()
        sprite?.remove()
      }
      active.clear()
    }
    cancel.current=stop
    function interrupt(){stop();last.current=undefined}
    const pref=matchMedia(reduced)
    pref.addEventListener?.('change',interrupt)
    window.addEventListener('resize',stop)
    document.addEventListener('visibilitychange',interrupt)
    window.addEventListener('pagehide',interrupt)
    return ()=>{
      stop()
      pref.removeEventListener?.('change',interrupt)
      window.removeEventListener('resize',stop)
      document.removeEventListener('visibilitychange',interrupt)
      window.removeEventListener('pagehide',interrupt)
    }
  },[])

  useLayoutEffect(()=>{
    const host=root.current
    const prev=last.current,now=frame(t)
    last.current=offline?undefined:now
    if(offline||instant||document.hidden||!host?.animate||matchMedia(reduced).matches){
      cancel.current()
      return
    }
    const events=cues(prev,now)
    if(prev&&(prev.step!==now.step||prev.deal!==now.deal))cancel.current()
    if(!events.length)return
    const run:Run=(el,name,frames,duration,delay=0,easing=enter,temporary=false)=>{
      if(!el)return
      const animation=el.animate(frames,{duration,delay,easing,fill:'backwards',id:'river:'+name})
      const active=animations.current
      active.set(animation,temporary?el:null)
      animation.onfinish=animation.oncancel=()=>{
        if(temporary)el.remove()
        active.delete(animation)
      }
    }
    animateTable(host,events,run)
  },[t,offline,instant])
  return root
}
