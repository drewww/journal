// Moving bullets between weeks, on stored week docs (week/format.js).
//
// "Bring to today" from an older week writes this week first (addToTop) and
// only then takes the bullets out of the older one (removeBullets): a failure
// in between leaves a copy in both, never in neither. Both are idempotent, so
// retrying after a conflict or a half-finished move is safe.

const ids = (nodes, out = new Set()) => {
  for (const n of nodes) {
    out.add(n.id);
    ids(n.children, out);
  }
  return out;
};

const allIds = (doc) => ids(Object.values(doc.days).flat());

/** The stored nodes (with subtrees) for these ids, top-to-bottom by day order on the page. */
export function findBullets(doc, wanted) {
  const out = [];
  const walk = (nodes) => {
    for (const n of nodes) {
      if (wanted.includes(n.id)) out.push(n);
      else walk(n.children);
    }
  };
  for (const date of Object.keys(doc.days).sort().reverse()) walk(doc.days[date]);
  return structuredClone(out);
}

/** A copy of `doc` with `nodes` at the top of `date`. Bullets already in the week are skipped. */
export function addToTop(doc, date, nodes) {
  const present = allIds(doc);
  const fresh = nodes.filter((n) => !present.has(n.id));
  const out = structuredClone(doc);
  if (fresh.length) out.days[date] = [...structuredClone(fresh), ...(out.days[date] ?? [])];
  return out;
}

/** A copy of `doc` without these bullets (and their subtrees). Days left empty are dropped. */
export function removeBullets(doc, gone) {
  const out = structuredClone(doc);
  const strip = (nodes) => nodes
    .filter((n) => !gone.includes(n.id))
    .map((n) => ({ ...n, children: strip(n.children) }));
  for (const date of Object.keys(out.days)) {
    out.days[date] = strip(out.days[date]);
    if (!out.days[date].length) delete out.days[date];
  }
  return out;
}
