import type { Metadata, Viewport } from 'next';
import './globals.css';
export const metadata:Metadata={
  title:'河岸牌桌 · 个人学习研究版',
  description:'用于研究多人回合与状态同步的程序示例。仅限个人学习研究，禁止任何形式的赌博，虚拟筹码不可兑换。',
  robots:{index:false,follow:false},
  icons:{icon:'/favicon.svg'},
  referrer:'no-referrer'
};
export const viewport:Viewport={width:'device-width',initialScale:1,viewportFit:'cover',themeColor:'#092e29'};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="zh-CN"><body>{children}</body></html>;
}
