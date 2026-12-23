import type { Metadata, Viewport } from 'next';
import './globals.css';
import './motion.css';
import './responsive.css';
import './controls.css';
export const metadata:Metadata={
  title:'河岸牌桌 · 开源研究版',
  description:'数学、前端设计与多端同步研究示例。演示严禁任何形式的赌博，虚拟筹码不可兑换。',
  robots:{index:false,follow:false},
  icons:{icon:'/favicon.svg'},
  referrer:'no-referrer'
};
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#092e29'};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="zh-CN"><body>{children}</body></html>;
}
