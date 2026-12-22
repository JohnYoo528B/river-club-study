import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {render} from '../scripts/notice.mjs'
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8').replaceAll('\r\n','\n')
test('the standalone notice matches the complete repository text',()=>{
  const doc=read('public/notice.html')
  assert.equal(doc,render(read('TERMS.md')))
  assert.equal((doc.match(/<section id=/g)||[]).length,6)
  assert.equal((doc.match(/<a href="https:/g)||[]).length,11)
  assert.ok(!/<(?:script|iframe|img|link|form)\b/i.test(doc))
  for(const term of ['个人','不支持、不鼓励、不认可','线下','负码不产生债务','技术支持','第八十二条','第三百零三条','清理','实际管理者'])
    assert.ok(doc.includes(term),term)
})
test('source license and service description remain distinct',()=>{
  const terms=read('TERMS.md')
  assert.equal(JSON.parse(read('package.json')).license,'Apache-2.0')
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].license,'Apache-2.0')
  assert.equal(read('LICENSE'),read('licenses/Apache-2.0.txt'))
  assert.match(terms,/不增加开源许可证中的用途限制/)
  assert.match(terms,/不提供作者托管的在线服务/)
  assert.match(terms,/不承诺未来功能更新/)
})
test('notice is visible before creating or joining and on the scoreboard',()=>{
  const entry=read('app/page.tsx')
  const form=entry.match(/<form\b[^>]*className="entry"[^>]*>[\s\S]*?<\/form>/)?.[0]
  assert.ok(form,'expected an entry form')
  const notice=form.indexOf('className="study-notice"')
  assert.ok(notice>0&&notice<form.indexOf('type="submit"'))
  assert.match(entry,/严禁任何形式的赌博/)
  assert.match(read('app/table.tsx'),/负码不产生债务.*href="\/notice\.html"/)
})
test('the local example keeps placeholder bindings and no remote running command',()=>{
  const config=JSON.parse(read('wrangler.jsonc'))
  const pkg=JSON.parse(read('package.json'))
  assert.equal(pkg.private,true)
  assert.equal(config.d1_databases.length,1)
  assert.equal(config.d1_databases[0].database_id,'00000000-0000-4000-8000-000000000000')
  assert.ok(!config.account_id&&!config.routes&&!config.route)
  assert.match(pkg.scripts.start,/--local\b.*--ip 127\.0\.0\.1/)
  assert.match(pkg.scripts['db:init'],/--local\b/)
  assert.doesNotMatch(JSON.stringify(pkg.scripts),/--remote|wrangler deploy/)
})
