"""Opt-in test of a freshly started local copy. Requires Playwright and Chrome.

Run from the project root with python -B -X utf8 scripts/browser/verify.py.
Each run creates a synthetic local room with three isolated browser contexts.
No screenshots, room codes, credentials or database files are written by this script.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path
from time import monotonic
from urllib.parse import urlsplit

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
BASE = "http://127.0.0.1:8787/"
API = BASE + "api/table"
DEVICES = ((390, 844, False), (320, 640, False), (430, 932, True))
NAMES = ("模拟甲", "模拟乙", "模拟丙")
TIMEOUT = 13_000


def require(condition, name):
    if not condition:
        raise AssertionError(name)


def local_only(url):
    u = urlsplit(url)
    return u.scheme == "http" and u.netloc == "127.0.0.1:8787"


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def close(page):
    button(page, "关闭").tap()
    page.locator('[role=dialog]').wait_for(state="hidden")


def probe(page):
    return page.evaluate("window.__studyQA")


def wait_view(page, timeout=TIMEOUT, **need):
    page.wait_for_function(
        """args => {
          const v=window.__studyQA?.view
          return v && Object.entries(args).every(([k,x]) => JSON.stringify(v[k])===JSON.stringify(x))
        }""",
        arg=need, timeout=timeout,
    )


def no_overflow(page):
    require(
        page.evaluate("""() => {
          const area=document.querySelector('.play')
          if(!area || document.documentElement.scrollWidth>innerWidth+1) return false
          const targets=area.querySelectorAll('.seat,.tableNo,.actions button,.console .win-banner,.board .card,.run-actions button')
          return [...targets].every(el=>{
            const r=el.getBoundingClientRect()
            return r.left>=-2 && r.right<=innerWidth+2 && r.top>=-2 && r.bottom<=innerHeight+2
          })
        }"""), "mobile viewport clips controls, cards, or seats",
    )


def settle_animations(page):
    page.wait_for_function(
        """() => {
          if(document.querySelector('.flight-layer > *')) return false
          const root = document.querySelector('.arena')
          if(!root) return false
          return !root.getAnimations({subtree:true}).some(a=>{
            const target=a.effect?.target
            if(!target?.closest?.('.card,.seat-head,.board,.flight-layer')) return false
            if(!Number.isFinite(a.effect?.getComputedTiming().endTime)) return false
            return a.playState==='running' || a.pending
          })
        }""", timeout=6_000,
    )


def stable_components(pages):
    return [{
        k:q["view"][k] for k in ("step", "turn", "next", "deadline", "pot", "target", "chips", "paid")
    } for q in map(probe,pages)]


def force_sync(pages, rounds=1):
    for _ in range(rounds):
        previous = [probe(p)["polls"] for p in pages]
        for p in pages:
            p.evaluate("window.dispatchEvent(new Event('pageshow'))")
            p.evaluate("window.dispatchEvent(new Event('online'))")
        for p, last in zip(pages, previous):
            p.wait_for_function("last=>window.__studyQA.polls>last", arg=last)


def no_replay(pages, rounds=2):
    for p in pages:
        settle_animations(p)
    before = [(q["flights"],q["boardStarts"],q["rivers"]) for q in map(probe,pages)]
    state = stable_components(pages)
    force_sync(pages, rounds)
    for p in pages:
        settle_animations(p)
    after = [(q["flights"],q["boardStarts"],q["rivers"]) for q in map(probe,pages)]
    require(after == before, "duplicate animated deal or board reveal after an unchanged poll")
    require(stable_components(pages) == state, "a sync changed the active hand")


def check_turn(pages, hand, actor, nxt, board, live, dealer, *, pot=None, timeout=TIMEOUT):
    for i,p in enumerate(pages,1):
        view = dict(hand=hand,me=i,turn=actor,next=nxt,dealer=dealer,board=board,participants=live)
        if pot is not None:
            view["pot"] = pot
        wait_view(p, timeout=timeout, **view)
        p.wait_for_function(
            """v=>{
              const one=s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)]
              const seat=s=>Number(one(s)?.dataset.seat||0)
              return seat('.seat.mine')===v.me
                && seat('.seat.active')===v.turn
                && seat('.seat.on-deck')===v.next
                && all('.seat.active').length===1
                && all('.seat.on-deck').length===(v.next?1:0)
                && all('.board .card:not(.empty)').length===v.board
                && all('.seat.live').map(p=>+p.dataset.seat).join()==v.participants.join()
                && all('.tableNo .in-hand i').map(p=>+p.textContent).join()==v.participants.join()
                && !!one('.actions')===(v.me===v.turn)
                && !one('.win-banner')
            }""", arg=view, timeout=timeout,
        )
        no_overflow(p)
        require(not probe(p)["violations"], "privacy or motion violations at action checkpoint")


def check_deal(pages, hand):
    for i,p in enumerate(pages):
        wait_view(p, hand=hand, shown=[], board=0, second=0)
        settle_animations(p)
        q = probe(p)
        require(not q["hidden"], "browser test window throttled in background")
        expected = 0 if DEVICES[i][2] else 6 * hand
        require(q["flights"]==expected, f"unexpected deal count on mobile {i+1}: {q['flights']} vs {expected}")
        require(p.locator(".arena .mine .card").count()==2, "own cards missing")
        require(p.locator(".arena .seat:not(.mine) .card").count()==0, "unshown face after new deal")
        require(p.locator(".arena .seat:not(.mine) .back").count()==4, "opponent backs missing")
        require(not p.locator(".seat.exposed,.folded-show,.winner,.outcome").count(), "stale result or reveal")


def check_end(pages, hand, live, twice=False):
    for i,p in enumerate(pages,1):
        wait_view(p, hand=hand, me=i, turn=0, participants=live, second=5 if twice else 0)
        p.locator(".win-banner").wait_for()
        v=probe(p)["view"]
        require(v["winners"] and set(v["winners"]).issubset(live), "winners not among final seats")
        p.wait_for_function(
            """w=>[...document.querySelectorAll('.seat.winner')].map(e=>+e.dataset.seat).join()===w.join()
              && document.querySelectorAll('.seat.finalist').length===window.__studyQA.view.participants.length
              && !document.querySelector('.seat.active,.seat.on-deck')""",
            arg=v["winners"],
        )
        require(sum(v["chips"])==15000, "virtual score sum changed at settlement")
        if hand<3:
            require(v["delay"]==15000,"automatic deadline is not 15 seconds")
        no_overflow(p)
        require(not probe(p)["violations"],"privacy or motion violations at result")
    views=[probe(p)["view"] for p in pages]
    require(all(v["winners"]==views[0]["winners"] and v["chips"]==views[0]["chips"] for v in views),"inconsistent public results")


def check_flop_reveal(pages, faces):
    for p in pages:
        wait_view(p,shown=[1],turn=2,next=3)
        p.locator(".slot1.folded.exposed .folded-show .card").last.wait_for()
        require(p.locator(".slot1 .seat-head .card").all_text_contents()==faces,"revealed cards inconsistent")
        require(p.locator(".seat:not(.mine):not(.slot1) .card").count()==0,"another face became visible")
    style=pages[1].evaluate("""() => ['.slot1 .card','.seat.mine .card'].map(s => {
        const c=getComputedStyle(document.querySelector(s));return [c.backgroundColor,c.backgroundImage]
    })""")
    require(style[0]!=style[1], "muck and live card backgrounds are identical")


def safe_summary(p):
    q=probe(p)
    return {k:q[k] for k in ("seq","polls","posts","violations","flights","reduced","newDeals",
                             "maxFlights","starts","boardStarts","rivers","maxMs","badHttp")}


def scenario(browser, expect, report, pages):
    started=monotonic()

    def checkpoint(name):
        report["stages"].append([name,round(monotonic()-started,2)])
        print("PASS",name,flush=True)

    def local_route(route):
        req=route.request
        if not local_only(req.url) or (req.method not in ("GET","HEAD") and not (req.method=="POST" and req.url==API)):
            report["blockedRequests"]+=1
            return route.abort("blockedbyclient")
        return route.continue_()

    def phone(index, link=BASE):
        require(local_only(link),"non-loopback browser target")
        w,h,reduced=DEVICES[index]
        ctx=browser.new_context(viewport={"width":w,"height":h},device_scale_factor=1,
            is_mobile=True,has_touch=True,locale="zh-CN",service_workers="block",
            reduced_motion="reduce" if reduced else "no-preference")
        ctx.route("**/*",local_route)
        ctx.add_init_script(path=str(HERE/"observer.js"))
        p=ctx.new_page()
        p.set_default_timeout(TIMEOUT)
        p.on("pageerror",lambda err:report["errors"].append("pageerror:"+str(index+1)+":"+getattr(err,"name","unknown")))
        pages.append(p)
        p.goto(link,wait_until="domcontentloaded")
        expect(p.get_by_role("alertdialog")).to_contain_text("严禁任何形式的赌博")
        expect(p.locator(".landing")).to_have_attribute("inert","")
        button(p,"我已满 18 岁，了解并同意").tap()
        expect(p.locator(".study-notice")).to_contain_text("严禁任何形式的赌博")
        p.locator("#player").fill(NAMES[index])
        button(p,"创建牌桌" if not index else "入座").tap()
        p.locator(".play").wait_for()
        return p

    # Hand one. Three isolated browsers, including one in reduced motion.
    report["phase"]="lobby"
    a=phone(0)
    button(a,"邀请").tap()
    invite=a.get_by_label("邀请链接",exact=True).input_value()
    require(bool(re.fullmatch(re.escape(BASE)+r"\?r=[A-HJ-NP-Z2-9]{8}",invite)),"invitation outside isolated local room")
    close(a)
    b,c=phone(1,invite),phone(2,invite)
    for p in pages:
        expect(p.locator(".seat")).to_have_count(3)
    button(a,"牌桌管理").tap()
    expect(a.locator(".people>div")).to_have_count(3)
    button(a,"玩法说明").tap()
    expect(a.locator(".rules")).to_be_visible()
    close(a)
    # User-triggered close while a sheet is still animating.
    before=a.evaluate("window.__studyQA.posts.deal||0")
    button(a,"牌桌管理").tap()
    a.locator('[role="dialog"][aria-label="牌桌管理"]').wait_for()
    a.keyboard.press("Tab")
    require(a.evaluate("!!document.activeElement.closest('[role=dialog]')"),"sheet lost keyboard focus")
    a.keyboard.press("Escape")
    a.keyboard.press("Escape")
    a.locator(".shade").wait_for(state="detached")
    require(a.evaluate("window.__studyQA.posts.deal||0")==before,"dismissed sheet invoked background action")
    b.locator(".points-open").tap()
    expect(b.locator(".score-notice")).to_contain_text("负码不产生债务")
    button(b,"退码").tap()
    b.get_by_label("退码数量",exact=True).fill("11")
    expect(b.locator(".scores [role=alert]")).to_be_visible()
    close(b)
    checkpoint("isolated profiles, study notice, menus and virtual-score validation")

    report["phase"]="opening"
    button(a,"开始发牌").tap()
    check_turn(pages,1,1,2,0,[1,2,3],1,pot=75)
    check_deal(pages,1)
    faces=a.locator(".seat.mine .card").all_text_contents()
    button(a,"放大我的底牌").tap()
    expect(a.locator(".zoom-hand .card")).to_have_count(2)
    button(a,"收起底牌").tap()
    checkpoint("3-seat deal, 6 back-only tokens, zero on reduced-motion profile")

    report["phase"]="chat"
    unchanged=stable_components(pages)
    for p in pages:
        button(p,"桌内聊天").tap()
        expect(p.locator(".post")).to_be_visible()
    for idx,p in enumerate(pages):
        p.get_by_label("聊天消息",exact=True).fill("本机模拟同步 "+str(idx+1))
        button(p,"发送").tap()
    for p in pages:
        wait_view(p,chat=3)
        expect(p.locator(".lines .bubble")).to_have_count(3)
        button(p,"全部记录").tap()
        expect(p.locator(".lines .event").first).to_be_visible()
        close(p)
    require(unchanged==stable_components(pages),"chat changed betting state")
    no_replay(pages,3)
    # A real browser offline/online transition must reconnect instantly without replay.
    a.context.set_offline(True)
    expect(a.locator(".disconnected")).to_be_visible()
    expect(button(a,"弃牌")).to_be_disabled()
    a.context.set_offline(False)
    expect(a.locator(".disconnected")).to_have_count(0)
    expect(button(a,"弃牌")).to_be_enabled()
    check_deal(pages,1)
    require(unchanged==stable_components(pages),"network recovery mutated the hand")
    checkpoint("three chat updates, history, repeated wakeups and offline recovery without redeal")

    report["phase"]="voluntary-fold"
    button(a,"弃牌").tap()
    check_turn(pages,1,2,3,0,[2,3],1,pot=75)
    unchanged=stable_components(pages)
    button(a,"亮手牌").tap()
    expect(a.locator(".confirm-action")).to_be_visible()
    button(a,"取消").tap()
    force_sync(pages)
    for p in (b,c):
        expect(p.locator(".slot1 .card")).to_have_count(0)
        wait_view(p,shown=[])
    expect(b.locator(".console .chips")).to_have_count(0)
    b.locator(".actions .raise-open").tap()
    field=b.get_by_label("本轮总额",exact=True)
    expect(field).to_have_value("100")
    field.fill("101")
    expect(b.locator(".raise .btn.primary")).to_be_disabled()
    button(b,"最小").tap()
    button(b,"+50").tap()
    expect(field).to_have_value("150")
    button(b,"加 5 点").tap()
    expect(field).to_have_value("155")
    button(b,"减 5").tap()
    expect(field).to_have_value("150")
    button(a,"亮手牌").tap()
    for p in pages:
        p.evaluate("window.__studyQA.allowedFold=true")
    button(a,"确认亮牌").tap()
    check_flop_reveal(pages,faces)
    button(a,"放大我的底牌").tap()
    expect(a.locator(".zoom-hand .folded-show .card")).to_have_count(2)
    button(a,"收起底牌").tap()
    require(stable_components(pages)==unchanged,"fold reveal changed turn, deadline, pot or balances")
    expect(field).to_have_value("150")
    checkpoint("cancel and confirm fold reveal, distinct style, stable open raise sheet")

    report["phase"]="bet-and-streets"
    b.locator(".raise .btn.primary").tap()
    check_turn(pages,1,3,0,0,[2,3],1,pot=200)
    wait_view(c,min=250)
    c.locator(".actions .raise-open").tap()
    expect(c.get_by_label("本轮总额",exact=True)).to_have_value("250")
    expect(c.locator(".limit")).to_contain_text("现注 150 ＋ 增量 100")
    expect(c.locator(".wager-context span").last).to_contain_text("200")
    close(c)
    c.locator(".actions .secondary").tap()
    check_turn(pages,1,2,3,3,[2,3],1,pot=300)
    no_replay(pages)
    for revealed,expected in [(3,4),(4,5),(5,None)]:
        b.locator(".actions .secondary").tap()
        check_turn(pages,1,3,0,revealed,[2,3],1,pot=300)
        c.locator(".actions .secondary").tap()
        if expected:
            check_turn(pages,1,2,3,expected,[2,3],1,pot=300)
            fingerprints=[]
            for p in pages:
                settle_animations(p)
                fingerprints.append(p.locator(".board .card:not(.empty)").all_text_contents())
            require(fingerprints[0]==fingerprints[1]==fingerprints[2],"public board disagreement")
            require(len(set(fingerprints[0]))==expected,"duplicate community cards")
    check_end(pages,1,[2,3])
    b.locator(".win-banner").tap()
    expect(b.locator(".outcome>div")).to_have_count(2)
    for p in pages:
        expect(p.locator(".arena .seat.exposed")).to_have_count(3)
    checkpoint("standard raise to 150 / minimum 250 / 200 more after posting 50, all streets, two-seat showdown")

    # Hand two. Previous dealer starts it, then an independent session is reloaded.
    report["phase"]="manual-next"
    a.locator(".deal-next").tap()
    check_turn(pages,2,2,3,0,[1,2,3],2,pot=75)
    expect(b.locator(".outcome")).to_have_count(0)
    check_deal(pages,2)
    a_before=probe(a)["flights"]
    button(a,"牌桌管理").tap()
    expect(button(a,"手牌结束后可切换发牌方式")).to_be_disabled()
    button(a,"回首页并保留座位").tap()
    a.locator(".resume").tap()
    wait_view(a,hand=2,me=1,turn=2)
    a.locator(".arena .seat.mine .card").last.wait_for()
    settle_animations(a)
    require(probe(a)["flights"]==a_before,"seat resume replayed a deal")
    report["cBeforeReload"]=safe_summary(c)
    c.reload(wait_until="domcontentloaded")
    expect(c.get_by_role("alertdialog")).to_be_visible()
    button(c,"暂不进入").tap()
    expect(c.locator(".play")).to_have_count(0)
    require(c.evaluate("!Object.values(window.__studyQA.posts).some(Boolean)"),"room contacted before notice acceptance")
    button(c,"重新查看风险提示").tap()
    button(c,"我已满 18 岁，了解并同意").tap()
    check_turn(pages,2,2,3,0,[1,2,3],2,pot=75)
    check_deal(pages,2)
    no_replay(pages)
    checkpoint("manual deal, auto-dismiss results, restore and reload without stale faces")

    report["phase"]="auto-next"
    button(b,"弃牌").tap()
    check_turn(pages,2,3,1,0,[1,3],2,pot=75)
    button(c,"弃牌").tap()
    check_end(pages,2,[1])
    expect(b.locator(".deal-next")).to_be_visible()
    # A 7–2 offsuit sweep may automatically reveal the sole winner.
    for p in pages:
        require(set(probe(p)["view"]["shown"]).issubset({1}),"fold exposed at settlement")
    button(c,"亮手牌").tap()
    for p in pages:
        p.locator(".slot3.exposed .folded-show").wait_for()
        expect(p.locator(".slot3 .card")).to_have_count(2)
    b.locator(".win-banner").tap()
    expect(b.locator(".outcome>div")).to_have_count(1)
    # Wait on authoritative hand state. The 15 s rule is checked by nextAt-ended.
    check_turn(pages,3,3,1,0,[1,2,3],3,pot=75,timeout=30_000)
    expect(b.locator(".outcome")).to_have_count(0)
    check_deal(pages,3)
    for i,p in enumerate(pages):
        q=probe(p)
        require(q["posts"].get("deal",0)==(2 if i==0 else 0),"automatic hand came from a manual request")
        require(q["newDeals"]==([2,3] if i==2 else [1,2,3]),"duplicate or missing new hand")
    checkpoint("post-result reveal, 15 s scheduled deal, dealer rotation exactly once")

    # Hand three. Two live all-ins, explicit two-board vote, one folded observer.
    report["phase"]="vote"
    c.locator(".actions .raise-open").tap()
    button(c.locator(".raise"),"全下").tap()
    c.locator(".raise .btn.primary").tap()
    check_turn(pages,3,1,2,0,[1,2,3],3)
    a.locator(".actions .secondary").tap()
    check_turn(pages,3,2,0,0,[1,2,3],3)
    button(b,"弃牌").tap()
    for p in pages:
        wait_view(p,hand=3,vote=True,turn=-1,shown=[],participants=[1,3])
        expect(p.locator(".arena .seat:not(.mine) .card")).to_have_count(0)
    expect(b.locator(".run-actions")).to_have_count(0)
    c.locator(".run-actions .primary").tap()
    wait_view(c,vote=True,voted=True,shown=[])
    a.locator(".run-actions .primary").tap()
    check_end(pages,3,[1,3],twice=True)
    for p in pages:
        expect(p.locator(".board .card:not(.empty)")).to_have_count(10)
        expect(p.locator(".run-result span")).to_have_count(2)
        if p!=b:
            expect(p.locator(".slot2 .card")).to_have_count(0)
    # Stop scheduling on our isolated test room only.
    button(a,"牌桌管理").tap()
    button(a,"关闭自动发牌，改由房主发牌").tap()
    for p in pages:
        wait_view(p,hand=3,timed=False,nextAt=0)
    no_replay(pages)
    b.locator(".run-result").tap()
    expect(b.locator(".outcome")).to_contain_text("A ·")
    expect(b.locator(".outcome")).to_contain_text("B ·")
    close(b)
    checkpoint("two-board vote, hidden observer, split outcome and schedule off")
    report["devices"]=[safe_summary(p) for p in pages]
    for row in [report["cBeforeReload"]]+report["devices"]:
        require(not row["violations"],"privacy or reduced-motion probe failed")
        require(not row["badHttp"],"unexpected HTTP status from local server")
    for i,row in enumerate(report["devices"]):
        motion=row["rivers"]
        if i<2:
            require(motion["deal"]==18 and motion["land"]==18,"wrong number of per-card deal and landing animations")
            require(motion["board"]==15,"missing or duplicate community flip")
            require(motion["result"]==6,"duplicate or missing ending on either result surface")
            # Visible cards never flip a second time. A sees B/C, C, C.
            # B sees A/C, C (+A on a 7-2 sweep), A/C.
            require(motion["show"] in ((8,) if i==0 else (10,12)),"duplicate or missing newly visible faces")
        else:
            require(not motion and not row["starts"],"reduced profile unexpectedly moved")
    require(not report["blockedRequests"],"non-local or unexpected request blocked")
    require(not report["errors"],"page errors detected")
    report["phase"]="complete"
    report["passed"]=True


def main():
    from playwright.sync_api import sync_playwright, expect
    expect.set_options(timeout=TIMEOUT)
    report={"phase":"launch","passed":False,"errors":[],"stages":[],"blockedRequests":0}
    pages=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel="chrome",headless=True)
        try:
            scenario(browser,expect,report,pages)
            profiles=report["devices"]+[report["cBeforeReload"]]
            print("PASS",sum(p["polls"] for p in profiles),"polls across three isolated profiles")
        except Exception as exc:
            # No raw response bodies, request identifiers, or browser logs.
            import traceback
            steps=[x.lineno for x in traceback.extract_tb(exc.__traceback__)
                   if Path(x.filename).name==Path(__file__).name]
            print("FAIL",report["phase"],type(exc).__name__,"at lines",steps,file=sys.stderr)
            return 1
        finally:
            browser.close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
