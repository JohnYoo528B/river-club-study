export const denominations=[5,20,50,100,500,1000,2000];
export function canBuild(n){return Number.isSafeInteger(n)&&n>=5&&n%5===0}
export function below(n){return Math.max(0,Math.floor(n/5)*5)}
export function indexOfAmount(n){return Math.max(0,Math.floor(n/5)-1)}
export function amountAtIndex(i){return (i+1)*5}
