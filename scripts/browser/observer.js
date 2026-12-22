// Non-invasive test probe. Only aggregate observations escape the page.
// It clones local synthetic test responses and never stores keys or card values.
(() => {
  if (location.origin !== 'http://127.0.0.1:8787' || self !== top) return;
  const q = window.__studyQA = {
    seq: 0, rev: -1, view: {}, polls: 0, posts: {}, violations: [], newDeals: [],
    flights: 0, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    starts: {}, rivers: {}, maxMs: {}, boardStarts: 0, maxFlights: 0, hidden: document.hidden, badHttp: []
  };
  const fail = s => {if (!q.violations.includes(s)) q.violations.push(s)};
  const originalAnimate = Element.prototype.animate;
  Element.prototype.animate = function(...args){
    const motion = originalAnimate.apply(this,args);
    if(motion.id.startsWith('river:')){
      const kind = motion.id.slice(6);
      q.rivers[kind]=(q.rivers[kind]||0)+1;
      q.maxMs[kind]=Math.max(q.maxMs[kind]||0,motion.effect.getComputedTiming().endTime);
      if(q.reduced) fail('WAAPI motion in reduced mode');
      if(kind==='deal' && (!this.matches('.back.in-flight') || this.textContent)) fail('Unexpected deal face');
      if(kind==='board' && !this.closest('.board'))fail('Wrong board target');
    }
    return motion;
  };
  const native = window.fetch;
  window.fetch = async function(...args) {
    const url = new URL(args[0]?.url || args[0],location.href);
    if (url.origin !== location.origin || url.pathname !== '/api/table') return native.apply(this,args);
    const kind = JSON.parse(args[1]?.body || '{}').type || '?';
    q.posts[kind] = (q.posts[kind] || 0) + 1;
    const response = await native.apply(this,args);
    if (kind === 'poll') q.polls++;
    if (response.status === 204) return response;
    if (!response.ok) {q.badHttp.push([kind,response.status]); return response}
    // Clone without delaying or changing what React receives.
    response.clone().json().then(r => {
      const t = r?.table;
      if (!t) return;
      q.seq++;
      if ('deck' in t || /"(?:key|lastOp|lastMessage|kickBy|seen)"\s*:/.test(JSON.stringify(t))) fail('Unexpected private field in view');
      for (const p of t.seats) {
        if (p.id !== t.me && !p.shown && (p.cards?.length || p.handName)) fail('Unshown opponent cards in JSON');
        if (p.id !== t.me && t.turn && p.shown && !p.folded) fail('Live hole cards in JSON before showdown');
        if (p.id !== t.me && t.turn && p.shown && !(t.hand === 1 && p.seatNo === 1 && q.allowedFold)) fail('Unexpected public fold');
        if (p.shown && p.cards?.length !== 2) fail('Exposed card count');
      }
      if (t.turn && t.finalists?.length) fail('Previous finalists on new hand');
      if (t.finalists?.some(p => 'cards' in p)) fail('Private card fields on finalists');
      if (!(r.v >= q.rev)) return;
      if (t.hand && t.hand !== q.view.hand) q.newDeals.push(t.hand);
      q.rev = r.v;
      q.view = {
        hand:t.hand, step:t.step, me:t.me, turn:t.turn, next:t.nextTurn, dealer:t.button,
        board:t.board.length, second:t.second?.length || 0, pot:t.pot, target:t.target,
        deadline:t.deadline, ended:t.ended, nextAt:t.nextAt, timed:t.timedRounds, vote:!!t.vote,
        voted:!!t.vote?.sent, delay:t.ended && t.nextAt?t.nextAt - t.ended:0,
        participants:t.seats.filter(s => s.playing && !s.folded).map(s=>s.seatNo),
        shown:t.seats.filter(s => s.shown).map(s=>s.seatNo),
        winners:t.finalists?.filter(s=>s.won>0).map(s=>s.seatNo) || [],
        chat:t.lines.filter(l=>l.who).length, min:t.legal?.min || 0,
        chips:t.seats.map(s=>s.chips), paid:t.seats.map(s=>s.paid),
        allIn:t.seats.filter(s=>s.playing && !s.folded && s.chips===0).length
      };
    }).catch(()=>fail('View decoding'));
    return response;
  };
  addEventListener('pagehide',()=>{q.away=true});
  addEventListener('unhandledrejection',()=>fail('Promise rejection'));
  addEventListener('animationstart',e=>{
    if (!e.target.closest?.('.play')) return;
    q.starts[e.animationName]=(q.starts[e.animationName]||0)+1;
    if (e.target.closest('.board') && e.target.matches('.card:not(.empty)')) q.boardStarts++;
    if (q.reduced && !e.target.matches('.spin') && e.target.closest('.arena,.sheet,.console')) {
      const durations = getComputedStyle(e.target).animationDuration.split(',').map(v => parseFloat(v)*(v.trim().endsWith('ms')?1:1000));
      if (durations.some(ms=>ms>=100)) fail('Reduced-motion CSS animation');
    }
  },true);
  const observed = new WeakSet();
  const observeFlight = el=>{
    if (observed.has(el)) return;
    observed.add(el);
    q.flights++;
    if (q.reduced) fail('Reduced-motion deal replay');
    if (el.querySelector('.card,[data-suit],[data-rank]') || el.matches('.card,[data-suit],[data-rank]') || /[♦♣♥♠]/.test(el.textContent)) fail('Face on deal token');
  };
  new MutationObserver(records=>{
    if (!document.querySelector('.arena')) return;
    for(const r of records)for(const n of r.addedNodes){
      if(n.nodeType!==Node.ELEMENT_NODE) continue;
      if (n.matches('.in-flight')) observeFlight(n);
      n.querySelectorAll('.in-flight').forEach(observeFlight);
    }
    q.maxFlights=Math.max(q.maxFlights,document.querySelectorAll('.in-flight').length);
    if (document.querySelector('.seat:not(.mine):not(.exposed) .card:not(.empty)')) fail('Unshown opponent face in DOM');
    if (document.querySelector('.flight-layer .card, .back .card, .back [data-rank], .back [data-suit]')) fail('Card behind a back or in flight');
    if (document.querySelector('.arena .turn-order') && document.querySelector('.seat.live.exposed:not(.mine) .card')) fail('Live hand exposed during action');
  }).observe(document,{subtree:true,attributes:true,attributeFilter:['class'],childList:true});
})();