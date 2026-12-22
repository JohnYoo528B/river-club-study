import { env } from 'cloudflare:workers';
import { apply, create, GameError, roomCode, tick, view, type Table, type Input } from '@/lib/game';
export const dynamic='force-dynamic';
const TTL=86_400_000;
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
function json(data:unknown,status=200){return Response.json(data,{status,headers})}
function fail(error:string,status=400){return json({error},status)}

export async function POST(req:Request){
  try{
    if(!req.headers.get('content-type')?.startsWith('application/json'))return fail('请刷新页面');
    if(Number(req.headers.get('content-length')||0)>2048)return fail('内容过长');
    const raw=await req.text();
    if(raw.length>2048)return fail('内容过长');
    const a=JSON.parse(raw) as Input;
    if(typeof a?.key!=='string'||!/^[a-f0-9]{40}$/.test(a.key)||typeof a.type!=='string')return fail('请刷新页面重试');
    const db=env.DB;
    if(!db)return fail('暂时无法连接牌桌',503);
    const now=Date.now();
    if(a.type==='create'){
      const t=create(roomCode(),a,now);
      await db.batch([
        db.prepare('DELETE FROM tables WHERE code IN (SELECT code FROM tables WHERE expires < ? LIMIT 24)').bind(now),
        db.prepare('INSERT INTO tables (code,revision,expires,data) VALUES (?,1,?,?)').bind(t.code,now+TTL,JSON.stringify(t))
      ]);
      return json({v:1,table:view(t,a.key,now)});
    }
    const code=a.code;
    if(typeof code!=='string'||!/^[A-HJ-NP-Z2-9]{8}$/.test(code))return fail('请输入 8 位房间号');
    for(let attempt=0;attempt<7;attempt++){
      const row=await db.prepare('SELECT revision,data FROM tables WHERE code=? AND expires>?').bind(code,now)
        .first<{revision:number,data:string}>();
      if(!row)return fail('房间不存在或已过期',404);
      const t:Table=JSON.parse(row.data);
      if(a.type!=='join'&&!t.seats.some(s=>s.key===a.key))return fail('座位已失效，请重新入桌',403);
      const timeout=tick(t,now);
      // Commit a timeout first so a late action can never overwrite it.
      const changed=timeout||apply(t,a,now);
      if(changed){
        const r=await db.prepare('UPDATE tables SET data=?,revision=revision+1,expires=? WHERE code=? AND revision=?')
          .bind(JSON.stringify(t),now+TTL,code,row.revision).run();
        if(!r.meta.changes || timeout)continue;
      }
      if(a.type==='leave'||a.type==='settleExit')return json({left:true});
      if(!changed&&a.type==='poll'&&a.since===row.revision)return new Response(null,{status:204,headers});
      return json({v:row.revision+Number(changed),table:view(t,a.key,now)});
    }
    return fail('牌桌正在同步，稍后再试',409);
  }catch(e){
    if(e instanceof GameError)return fail(e.message);
    if(e instanceof SyntaxError)return fail('请求格式有误');
    return fail('牌桌暂时无法连接，请稍后重试',503);
  }
}
