// 競輪ドラゴン LP 軽量アニメーション制御（案A・案B・案C）
// - IntersectionObserver で画面突入時の1回だけクラス付与（スクロール監視の常駐負荷ゼロ）
// - トレカカードの軽量 3D チルト＆ホログラム反射追従（requestAnimationFrame スロットル）
// - prefers-reduced-motion: reduce 時は即座に無効化

(function initKdLpMotion() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  if (!document.body.classList.contains('kd-top')) return;

  const reducedQuery = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
  if (reducedQuery && reducedQuery.matches) return;
  if (typeof window.IntersectionObserver !== 'function') return;

  // 出演現役選手カードのスタッガー番号（0〜7）を付与
  const riderCards = document.querySelectorAll('.kd-rider-card');
  riderCards.forEach((card, index) => {
    card.style.setProperty('--rider-delay', String(Math.min(index, 8)));
  });

  document.documentElement.classList.add('kd-motion-ready');

  const observeOnce = (elements, className, threshold = 0.14) => {
    const targets = Array.from(elements).filter(Boolean);
    if (!targets.length) return null;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add(className);
          io.unobserve(entry.target);
        }
      },
      { threshold, rootMargin: '0px 0px -6% 0px' }
    );
    for (const el of targets) io.observe(el);
    return io;
  };

  // 案B：現役選手グリッド・選手トレカデッキ展開 ／ 案C：3車ライン到着
  const inviewObserver = observeOnce(
    [
      document.querySelector('.kd-riders-section'),
      document.querySelector('.kd-toreca'),
      document.querySelector('.footer'),
    ],
    'is-inview',
    0.12
  );

  // 案C：「部外秘」スタンプ打刻＆セクションワッペン着地
  const stampObserver = observeOnce(
    [
      document.querySelector('.kd-get:nth-child(2)'),
      document.querySelector('.kd-patch--get'),
      document.querySelector('.kd-patch--offer'),
    ],
    'is-stamped',
    0.28
  );

  // 案B：選手トレカのリアル3Dチルト＆ホログラム光沢追従（PCポインター＋スマホタッチ短時間反応）
  const torecaCards = document.querySelectorAll('.kd-toreca-card');
  torecaCards.forEach((card) => {
    let rafId = null;

    const applyTilt = (clientX, clientY) => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        rafId = null;
        const rect = card.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
        const py = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
        const ry = ((px - 0.5) * 14).toFixed(2) + 'deg';
        const rx = ((0.5 - py) * 12).toFixed(2) + 'deg';
        const glare = ((px - 0.5) * 110).toFixed(1) + '%';
        card.style.setProperty('--rx', rx);
        card.style.setProperty('--ry', ry);
        card.style.setProperty('--glare-shift', glare);
        card.dataset.tilting = 'true';
      });
    };

    const resetTilt = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      delete card.dataset.tilting;
      card.style.removeProperty('--rx');
      card.style.removeProperty('--ry');
      card.style.removeProperty('--glare-shift');
    };

    card.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      applyTilt(e.clientX, e.clientY);
    }, { passive: true });

    card.addEventListener('pointerleave', resetTilt, { passive: true });
    card.addEventListener('blur', resetTilt, { passive: true });
  });

  if (reducedQuery && reducedQuery.addEventListener) {
    reducedQuery.addEventListener('change', (e) => {
      if (e.matches) {
        document.documentElement.classList.remove('kd-motion-ready');
        if (inviewObserver) inviewObserver.disconnect();
        if (stampObserver) stampObserver.disconnect();
      }
    });
  }
})();
