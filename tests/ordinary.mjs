// Keep fixtures testing exact ordinary pots independent of random 7-2 bonuses.
export function ordinary(t){
  for(const p of t.seats){
    if(p.cards.some(c=>c.rank===2)&&p.cards.some(c=>c.rank===7)){
      const j=t.deck.findIndex(c=>![2,7].includes(c.rank));
      [p.cards[0],t.deck[j]]=[t.deck[j],p.cards[0]];
    }
  }
}
