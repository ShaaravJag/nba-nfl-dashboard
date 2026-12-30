// Combines two copies of the bets and pins, so neither one overwrites the other.
// Pure functions: no network, no storage.
//
// A bet that is on one side only was either added there or deleted from the
// other. The record -- what the other side had last time -- tells them apart.
// With no record there is no telling, so everything is kept: a bet you have to
// delete twice is better than one that vanished.

// Changes whenever a bet does: by hand (editedAt) or by settling.
const stampOf = (bet) => `${bet.editedAt || 0}:${bet.result?.at ?? ''}`;

/** What a copy holds, small enough to keep and compare against later. */
export function recordOf({ bets, pins }) {
  return {
    bets: Object.fromEntries(bets.map((b) => [b.id, stampOf(b)])),
    pins: { ...pins },
  };
}

/**
 * Stamp a bet you changed by hand. Always later than the stamp it replaces,
 * even if the device that wrote that one has a fast clock.
 */
export function markEdited(bet, now = Date.now()) {
  bet.editedAt = Math.max(now, (bet.editedAt || 0) + 1);
}

// The later hand edit wins. Settling isn't a hand edit, so it never beats one;
// it only breaks a tie. Otherwise both hold the same bet.
function newer(here, there) {
  const a = here.editedAt || 0;
  const b = there.editedAt || 0;
  if (a !== b) return a > b ? here : there;
  return here.result && !there.result ? here : there;
}

/**
 * { bets, pins, localChanged, remoteChanged }: the combined copy, and which
 * side is missing something from it. The merge says so itself because the
 * copies can't be compared as text: the database reorders fields.
 */
export function merge(record, local, remote) {
  const out = { bets: [], pins: {}, localChanged: false, remoteChanged: false };
  const localBets = new Map(local.bets.map((b) => [b.id, b]));
  const remoteIds = new Set(remote.bets.map((b) => b.id));

  // Bets added here go on top, as they do in the app; the rest keep the other
  // side's order.
  for (const bet of local.bets) {
    if (remoteIds.has(bet.id)) continue;
    if (record && bet.id in record.bets) { out.localChanged = true; continue; }   // deleted there
    out.bets.push(bet);
    out.remoteChanged = true;
  }
  for (const there of remote.bets) {
    const here = localBets.get(there.id);
    if (!here) {
      if (record && there.id in record.bets) { out.remoteChanged = true; continue; }   // deleted here
      out.bets.push(there);
      out.localChanged = true;
      continue;
    }
    const bet = newer(here, there);
    out.bets.push(bet);
    if (stampOf(here) !== stampOf(there)) out[bet === here ? 'remoteChanged' : 'localChanged'] = true;
  }

  const localPins = local.pins || {};
  const remotePins = remote.pins || {};
  for (const key of new Set([...Object.keys(localPins), ...Object.keys(remotePins)])) {
    const here = localPins[key];
    const there = remotePins[key];
    const known = !!record && key in record.pins;
    if (here !== undefined && there !== undefined) {
      out.pins[key] = Math.max(here, there);
      if (here > there) out.remoteChanged = true;
      if (here < there) out.localChanged = true;
    } else if (here !== undefined) {
      if (known) out.localChanged = true;
      else { out.pins[key] = here; out.remoteChanged = true; }
    } else if (known) out.remoteChanged = true;
    else { out.pins[key] = there; out.localChanged = true; }
  }
  return out;
}

/** How many bets and pins differ from the record: added, deleted or changed. */
export function waitingCount(record, local) {
  const then = record || { bets: {}, pins: {} };
  const now = recordOf(local);
  const differ = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).length;
  return differ(then.bets, now.bets) + differ(then.pins, now.pins);
}
