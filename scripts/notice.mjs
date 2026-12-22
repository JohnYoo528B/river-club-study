// Render the limited document format used by TERMS.md. No remote fonts or scripts.
import {readFileSync,writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

const escapeHTML=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const inline=s=>escapeHTML(s)
  .replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
  .replace(/\[([^\]]+)]\((https:\/\/[^\s"<>]+?)\)/g,'<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
export function render(source){
  const [title,version,stand,ban,...rest]=source.trim().replaceAll('\r\n','\n').split(/\n\n+/)
  if(!title.startsWith('# ')||!rest[0].startsWith('## '))throw Error('Unexpected TERMS.md headings')
  const sections=[]
  for(const paragraph of rest){
    if(paragraph.startsWith('## ')){
      sections.push({name:paragraph.slice(3),body:[]})
    }else{
      const block=paragraph.startsWith('- ')?'<ul>'+paragraph.split('\n').map(line=>'<li>'+inline(line.slice(2))+'</li>').join('')+'</ul>':'<p>'+inline(paragraph)+'</p>'
      sections.at(-1).body.push(block)
    }
  }
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light">
<title>${escapeHTML(title.slice(2))}</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6ef;color:#1b342f;font:16px/1.82 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;overflow-wrap:anywhere}
header{background:#093d34;color:#fcfaf0;border-top:5px solid #dcb760}
main,.head{width:min(100% - 40px,740px);margin:auto}.head{padding:38px 0 32px}
.brand{letter-spacing:.14em;color:#ffda82;font-weight:800;font-size:13px}
h1{font-size:clamp(24px,4.6vw,36px);line-height:1.36;margin:12px 0 6px}
header small{color:#c0e2d4}main{padding-bottom:50px}
.alert{background:#fff3cd;border-left:4px solid #b48322;padding:15px 18px;margin:24px 0;color:#55350b;border-radius:0 12px 12px 0}
p{margin:12px 0}.alert p:first-child{margin-top:0}.alert p:last-child{margin-bottom:0}
nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,270px),1fr));gap:5px 18px}
a{color:#116555;text-decoration-thickness:1px;text-underline-offset:4px}
nav a{font-size:15px;padding:6px 0;font-weight:650}
section{margin-top:26px;border-top:1px solid #c4d5c9;scroll-margin:12px}
h2{font-size:21px;margin:20px 0 10px;color:#0b493b;line-height:1.5}
ul{padding-left:1.3em}li{margin:12px 0}li::marker{color:#877024}
footer{margin-top:28px;border-top:1px solid #c4d5c9;padding-top:18px}
@media print{body{font-size:10.5pt;background:white;line-height:1.55}header,header small,header .brand{background:white;color:#18352e}.head{padding:12pt 0}nav,footer{display:none}h2{break-after:avoid;font-size:14pt}p,li{orphans:3;widows:3}section{margin-top:12pt}.alert{margin:12pt 0}}
</style></head>
<body id="top"><header><div class="head"><div class="brand">RIVER CLUB　/　研究版</div>
<h1>${inline(title.slice(2))}</h1><small>${inline(version)}</small></div></header>
<main><div class="alert"><p>${inline(stand)}</p><p>${inline(ban)}</p></div>
<nav aria-label="声明目录">${sections.map((s,i)=>'<a href="#part-'+(i+1)+'">'+escapeHTML(s.name)+'</a>').join('\n')}</nav>
${sections.map((s,i)=>'<section id="part-'+(i+1)+'"><h2>'+escapeHTML(s.name)+'</h2>\n'+s.body.join('\n')+'</section>').join('\n')}
<footer><a href="#top">返回顶部 ↑</a></footer></main></body></html>\n`
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  writeFileSync(new URL('../public/notice.html',import.meta.url),render(readFileSync(new URL('../TERMS.md',import.meta.url),'utf8')))
}
