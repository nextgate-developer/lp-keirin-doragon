export function sessionTimes(session) {
  // 日付のみの回は掲載期限だけを持つ。仮の開始時刻を配信予約に渡さない。
  if (session.day) return { start:null, end:Date.parse(session.day+'T00:00:00+09:00')+86400000 };
  return { start: Date.parse(session.startsAt), end: Date.parse(session.endsAt) };
}
export function sessionDay(session) { return session.day || session.startsAt.slice(0, 10); }
export function formatDay(day, full = false) {
  const [y,m,d] = day.split('-').map(Number);
  const weekday = '日月火水木金土'[new Date(day+'T00:00:00Z').getUTCDay()];
  return `${full ? y+'/' : ''}${m}/${d}（${weekday}）`;
}
export function displayTime(session) {
  if (session.day) return session.timeLabel;
  const note = session.approximate ? '頃' : '';
  const nextDay = session.endsAt.slice(0,10) !== session.startsAt.slice(0,10) ? '翌' : '';
  return `${session.startsAt.slice(11,16)}${note}〜${nextDay}${session.endsAt.slice(11,16)}${note}`;
}
export function allSessions(topics) {
  return topics.flatMap(topic=>topic.sessions.map(session=>({
    ...sessionTimes(session), date:sessionDay(session), time:displayTime(session),
    title:topic.title, route:`/topics/${topic.slug}.html`, tentative:topic.tentative,
  }))).sort((a,b)=>a.date.localeCompare(b.date) || a.start-b.start || a.end-b.end || a.route.localeCompare(b.route));
}
export function selectSession(sessions, now) {
  if (!Number.isFinite(now)) return { phase:'empty', session:null };
  const session=sessions.find(item=>item.end>now);
  if (session?.start === null) return {phase:'date-only',session};
  return session ? {phase:now<session.start?'upcoming':'scheduled-window',session} : {phase:'empty',session:null};
}
