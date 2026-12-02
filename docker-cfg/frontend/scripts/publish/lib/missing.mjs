/**
 * `publish --only-missing`: publish exactly the committed versions npm lacks.
 *
 * This is the CI mode. Versions were decided and committed by `bump` (which
 * already left unchanged widgets at their published version), so here nothing
 * is bumped and nothing is compared by content: a row is published if and
 * only if npm does not have its version yet. Re-running the same tag is a
 * no-op, not an "already on npm" failure.
 */

/** Marks rows already on npm as skipped. Throws when the registry gave no answer. */
export function keepMissing(rows) {
  const unknown = rows.filter((r) => r.publish && r.onNpm === null);
  if (unknown.length) {
    throw new Error(`Registry unreachable — cannot tell what is missing: ${unknown.map((r) => r.member.name).join(', ')}`);
  }
  for (const r of rows) {
    if (r.publish && r.onNpm === true) {
      r.publish = false;
      r.skipReason = 'skip: already on npm';
    }
  }
  return rows;
}
