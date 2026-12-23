// All amounts are the player's total commitment on this street.
type Bounds={min:number,max:number,allIn:boolean}
export function amountControls({min,max,allIn}:Bounds) {
  const steps=Math.ceil((max-min)/5);
  const at=(i:number)=>Math.min(max,min+Math.max(0,i)*5);
  const index=(v:number)=>v>=max?steps:Math.max(0,Math.floor((v-min)/5));
  const valid=(v:number)=>Number.isSafeInteger(v)&&min<=v&&v<=max&&
    ((v-min)%5===0||(allIn&&v===max));
  // Manual input may be between two ticks. Step to the nearest tick in that
  // direction. An odd last all-in must not skip the final regular tick.
  const shift=(v:number,dir:-1|1)=>{
    if(v<min)return min;
    if(v>max)return max;
    const i=index(v);
    return at(dir===1?i+1:at(i)<v?i:i-1);
  };
  const fraction=(v:number)=>v<min||v>=max?null:at(index(v));
  return {steps,at,index,valid,shift,fraction};
}
export function readAmount(text:string){
  const v=text.normalize('NFKC').trim();
  if(!v)return '';
  if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(v))return null;
  const digits=v.replaceAll(',','');
  return digits.length<=12?String(Number(digits)):null;
}
