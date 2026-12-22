// トップのお知らせカード（src/fragments/home-special.html）を、data-show-until の日時を過ぎたら個別に隠す。
// すべてのカードが期限切れになったら外側のセクション（.kd-special）も隠す。
const cards=[...document.querySelectorAll('[data-show-until]')];
if(cards.length){
  const update=()=>{
    const now=Date.now();
    for(const card of cards){
      const until=Date.parse(card.dataset.showUntil);
      card.hidden=Number.isFinite(until)&&now>=until;
    }
    for(const section of document.querySelectorAll('.kd-special')){
      const inner=[...section.querySelectorAll('[data-show-until]')];
      if(inner.length)section.hidden=inner.every((el)=>el.hidden);
    }
  };
  update();
  window.setInterval(update,30000);
  window.addEventListener('focus',update);
  window.addEventListener('pageshow',update);
  document.addEventListener('visibilitychange',update);
}
