// 出演者データ（guests.json）から、本文（page）がある人だけの個別ページを取り出す純関数。
export function guestPages(guestsData) {
  return guestsData.groups.flatMap((group) => group.items).filter((guest) => guest.slug && guest.page);
}

export function guestPath(guest) {
  return `/guests/${guest.slug}.html`;
}

// 秒 → 「27:36」
export function clockLabel(seconds) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
