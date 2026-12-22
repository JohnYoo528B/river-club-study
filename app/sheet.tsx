"use client"
import {useLayoutEffect,useRef,type ReactNode} from 'react'
import {X} from 'lucide-react'

const interactive='button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),[tabindex="0"]'
export function Sheet({title,children,close}:{title:string,children:ReactNode,close:()=>void}){
  const dialog=useRef<HTMLElement>(null)
  const closing=useRef(false)
  const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined)
  const closeRef=useRef(close)
  useLayoutEffect(()=>{closeRef.current=close},[close])
  // Only a manual dismissal has an exit transition. A change of deal unmounts immediately.
  function dismiss(){
    if(closing.current)return
    const panel=dialog.current
    if(!panel||matchMedia('(prefers-reduced-motion: reduce)').matches||panel.querySelector('.zoom-hand')){
      closeRef.current()
      return
    }
    closing.current=true
    panel.parentElement?.classList.add('leaving')
    panel.inert=true
    timer.current=setTimeout(()=>closeRef.current(),140)
  }
  useLayoutEffect(()=>{
    const panel=dialog.current!
    const previous=document.activeElement
    panel.focus({preventScroll:true})
    const onKey=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){
        e.preventDefault()
        dismiss()
      }
      if(e.key!=='Tab')return
      const choices=Array.from(panel.querySelectorAll<HTMLElement>(interactive)).filter(x=>x.getClientRects().length)
      const first=choices[0],last=choices.at(-1)
      if(!first||!last){e.preventDefault();return}
      if(!panel.contains(document.activeElement)||document.activeElement===panel||
         (e.shiftKey?document.activeElement===first:document.activeElement===last)){
        e.preventDefault()
        ;(e.shiftKey?last:first).focus()
      }
    }
    window.addEventListener('keydown',onKey)
    return ()=>{
      clearTimeout(timer.current)
      window.removeEventListener('keydown',onKey)
      if(previous instanceof HTMLElement&&previous.isConnected)previous.focus({preventScroll:true})
    }
  },[])
  return <div className="shade" onClick={e=>{if(e.target===e.currentTarget)dismiss()}}>
    <section ref={dialog} className="sheet" role="dialog" aria-modal="true" tabIndex={-1} aria-label={title}>
      <div className="sheetbar"><h2>{title}</h2><button className="round" aria-label="关闭" onClick={dismiss}><X size={21}/></button></div>
      {children}
    </section>
  </div>
}
