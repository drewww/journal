// Startup timing: how long opening the app took and where the time went,
// shown at the bottom of the ☰ menu (so it can be read on a phone) and in
// the console. All times are from the moment the app was opened.
//
//   page     until the page (HTML) arrived — from the device copy, or the network
//   scripts  loading and starting the app's code
//   week     fetching this week from the server (server: time spent in the Worker)
//   drawing  building the editors

const marks = {};
export const mark = (name) => { marks[name] ??= performance.now(); };

const ms = (v) => (v == null ? null : Math.max(0, Math.round(v)));

export function startupTimes() {
  const nav = performance.getEntriesByType('navigation')[0];
  const week = performance.getEntriesByType('resource').find((r) => /\/api\/weeks\/[^/]+$/.test(r.name));
  const pageEnd = nav ? nav.responseEnd : null;
  return {
    total: ms(marks.shown),
    page: ms(pageEnd),
    scripts: ms(marks.script - (pageEnd ?? 0)),
    week: week ? ms(week.responseEnd - week.startTime) : null,
    server: ms(week?.serverTiming?.find((s) => s.name === 'app')?.duration),
    drawing: week && marks.shown ? ms(marks.shown - week.responseEnd) : null,
  };
}

export function describeStartup(t) {
  if (t.total == null) return '';
  const parts = [
    t.page != null && `page ${t.page}`,
    t.scripts != null && `scripts ${t.scripts}`,
    t.week != null && `week ${t.week}${t.server != null ? ` (server ${t.server})` : ''}`,
    t.drawing != null && `drawing ${t.drawing}`,
  ].filter(Boolean);
  return `Opened in ${t.total} ms${parts.length ? `: ${parts.join(' · ')}` : ''}`;
}
