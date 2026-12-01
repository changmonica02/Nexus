import { activeFixed,binaryState,State, localStudyDay, type StudyCard, type StudySnapshot, type StudyState } from './studyFSRS';
import {isLearned, displayStudyCards, makeSession, type StudySession } from './studySessions';

export function isUnintroduced(state: StudyState) {
  return !activeFixed(state) && state.fsrs == null && state.legacy_due_at == null && state.introduced_at == null;
}
export function isShortStep(state: StudyState, now: number) {
  const card = activeFixed(state)?state.fixed:state.fsrs;
  return Number.isFinite(now)&&!!card && (card.state === State.Learning || card.state === State.Relearning)
    && card.last_review != null;
}
export function dueAt(state: StudyState, now: number) {
  // Existing learned legacy cards have no fabricated FSRS state; their first real grade initializes it.
  return (activeFixed(state)?state.fixed?.due:state.fsrs?.due) ?? state.legacy_due_at ?? (state.introduced_at != null ? now : Infinity);
}
export function dailyNewUsed(snapshot: StudySnapshot, now: number) {
  const day = localStudyDay(now);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  end.setHours(0, 0, 0, 0);
  const from = start.getTime(), until = end.getTime();
  return new Set([
    ...snapshot.events.filter(e => e.kind === 'introduce' && e.local_day === day).map(e => e.card_id),
    ...snapshot.states.filter(s => s.introduced_at != null && s.introduced_at >= from && s.introduced_at < until).map(s => s.id),
  ]).size;
}
// Presentation consumes quota but is not yet a due review/forgotten backlog.
export function countsAsBacklog(state:StudyState,now:number){
  return (activeFixed(state)||state.fsrs!=null||state.legacy_due_at!=null||state.learned_at!=null)&&dueAt(state,now)<=now;
}
function eligible(snapshot: StudySnapshot, states: Map<string, StudyState>, ordered = false) {
  const cards = ordered ? displayStudyCards(snapshot.cards, snapshot.settings.sort_mode ?? 'custom') : snapshot.cards;
  return cards.filter(c => !c.deleted_at && !c.hidden && c.front.trim() && c.back.trim() && states.has(c.id) && !states.get(c.id)!.conflict);
}
/** Partial Fisher–Yates: every eligible new card has the same chance of a batch slot. */
export function sampleNewCards<T>(candidates: readonly T[], count: number, random = Math.random): T[] {
  const pool = [...candidates], size = Math.min(pool.length, Math.max(0, count));
  for (let i = 0; i < size && i < pool.length - 1; i++) {
    const j = i + Math.floor(random() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, size);
}
export function planScheduled(snapshot: StudySnapshot, now: number, random = Math.random) {
  const states = new Map(snapshot.states.map(s => [s.id, s]));
  const cards = eligible(snapshot, states, true);
  const limit = snapshot.settings.review_limit ?? 100;
  const short = cards.filter(c => isShortStep(states.get(c.id)!, now)&&dueAt(states.get(c.id)!,now)<=now).sort((a,b)=>dueAt(states.get(a.id)!,now)-dueAt(states.get(b.id)!,now)||a.sort_order-b.sort_order);
  const dueBacklog = cards.filter(c => countsAsBacklog(states.get(c.id)!,now)).length;
  const canIntroduce = dueBacklog < (snapshot.settings.new_pause_threshold ?? 200);
  const reviews = cards.filter(c => !isUnintroduced(states.get(c.id)!) && !isShortStep(states.get(c.id)!, now) && dueAt(states.get(c.id)!, now) <= now);
  const randomKeys = new Map(snapshot.settings.review_order === 'random' ? reviews.map(c => [c.id, random()]) : []);
  reviews.sort((a, b) => {
    const sa = states.get(a.id)!, sb = states.get(b.id)!;
    if (snapshot.settings.review_order === 'random') return randomKeys.get(a.id)! - randomKeys.get(b.id)!;
    return dueAt(sa, now) - dueAt(sb, now) || a.sort_order - b.sort_order;
  });
  const fresh = canIntroduce ? sampleNewCards(cards.filter(c => isUnintroduced(states.get(c.id)!)),
    Math.max(0, snapshot.settings.new_limit - dailyNewUsed(snapshot, now)), random) : [];
  let combined: StudyCard[];
  if (snapshot.settings.card_order === 'review-first') combined = [...reviews, ...fresh];
  else if (snapshot.settings.card_order === 'mixed') {
    combined = []; for (let i = 0; i < Math.max(fresh.length, reviews.length); i++) { if (fresh[i]) combined.push(fresh[i]); if (reviews[i]) combined.push(reviews[i]); }
  } else combined = [...fresh, ...reviews];
  const planned = [...short, ...combined].slice(0,limit);
  const earlyIds = new Set<string>();
  if (snapshot.settings.study_mode === 'endless' && planned.length < limit) {
    const selected = new Set(planned.map(c => c.id));
    const future = cards.filter(c => !selected.has(c.id) && isLearned(states.get(c.id)!) && !isShortStep(states.get(c.id)!,now) && binaryState(states.get(c.id)!).level==='general' && dueAt(states.get(c.id)!, now) > now)
      .sort((a,b) => dueAt(states.get(a.id)!,now) - dueAt(states.get(b.id)!,now));
    for (const c of future.slice(0,limit-planned.length)) { planned.push(c); earlyIds.add(c.id); }
  }
  return { cards: planned, shortIds: new Set(short.slice(0,limit).map(c => c.id)), earlyIds, dueCount: reviews.length, limit };
}
/** A presented new card has consumed quota, but has no review schedule yet. */
export function effectiveReviewDue(state: StudyState) {
  const due = (activeFixed(state) ? state.fixed?.due : state.fsrs?.due) ?? state.legacy_due_at;
  return !state.conflict && due != null && Number.isFinite(due) ? due : null;
}

export function scheduledCounts(snapshot: StudySnapshot, now: number) {
  const states = new Map(snapshot.states.map(state => [state.id, state]));
  return eligible(snapshot, states).reduce((counts, card) => {
    const state = states.get(card.id)!;
    const due = effectiveReviewDue(state);
    if (due !== null && due <= now) counts.review++;
    else if (isUnintroduced(state)) counts.new++;
    else if (isShortStep(state, now) || (due === null && state.introduced_at != null && state.learned_at == null)) counts.learning++;
    return counts;
  }, { new: 0, learning: 0, review: 0 });
}
export function makeScheduled(snapshot: StudySnapshot, now: number, id: string) {
  const plan = planScheduled(snapshot, now);
  const session = makeSession(snapshot, 'scheduled', plan.cards, now, id);
  session.settings_snapshot = structuredClone(snapshot.settings.style!);
  session.study_mode = snapshot.settings.study_mode ?? 'scheduled';
  session.quota_limit = plan.limit;
  for (const t of session.targets) { t.counts_toward_limit = true; t.early_review = plan.earlyIds.has(t.card_id); }
  return session.settings_snapshot?.interval_version===2 ? session : refreshScheduled(session, snapshot, now);
}
/** Derive availability from actual FSRS due, never a session-only mastery loop. */
export function refreshScheduled(session: StudySession, snapshot: StudySnapshot, now: number): StudySession {
  if(session.ended_at!=null)return {...session,queue:[],presented_card_id:null};
  const states = new Map(snapshot.states.map(s => [s.id, s]));
  const addLearningSteps = session.completed_at == null && !session.settings_snapshot?.interval_version;
  const cards = eligible(snapshot, states, addLearningSteps);
  const activeCards = new Map(snapshot.cards.filter(c => !c.deleted_at && c.front.trim() && c.back.trim()).map(c => [c.id,c]));
  const targets = session.targets.filter(t => activeCards.has(t.card_id) && states.get(t.card_id)?.generation === t.generation).map(t => ({ ...t }));
  // Due learning steps may enter unused slots; repeat answers never add a second target.
  if (addLearningSteps) for (const c of cards) {
    const s = states.get(c.id)!;
    if (isShortStep(s, now)&&dueAt(s,now)<=now&&targets.length<(session.quota_limit??100) && !targets.some(t => t.card_id === c.id)) targets.push({ card_id: c.id, generation: s.generation, easy_at: null, official_event_id: null, event_id: crypto.randomUUID(), attempts: 0, counts_toward_limit: true });
  }
  const backlog=cards.filter(c=>countsAsBacklog(states.get(c.id)!,now)).length;
  let newRemaining = backlog>=(snapshot.settings.new_pause_threshold??200)?0:Math.max(0, snapshot.settings.new_limit - dailyNewUsed(snapshot, now));
  const ready: typeof targets = [], waiting: typeof targets = [];
  let blocked=0;
  for (const t of targets) {
    const s = states.get(t.card_id)!;
    if(activeCards.get(t.card_id)?.hidden)continue;
    if (session.completed_at != null || t.skipped || !!session.settings_snapshot?.interval_version&&t.easy_at!=null) continue;
    if(s.conflict){blocked++;continue;}
    if (isUnintroduced(s)) {
      if (newRemaining-- > 0) { t.easy_at = null; ready.push(t); }
      else { t.skipped = true; t.easy_at = null; }
    } else if (dueAt(s, now) <= now) { t.easy_at = null; ready.push(t); }
    else if (t.early_review && !t.official_event_id) { t.easy_at=null;ready.push(t); }
    else if (isShortStep(s, now)) { t.easy_at = null; waiting.push(t); }
    else t.easy_at ??= now;
  }
  ready.sort((a, b) => Number(isShortStep(states.get(b.card_id)!, now)) - Number(isShortStep(states.get(a.card_id)!, now))
    || (isShortStep(states.get(a.card_id)!, now) ? dueAt(states.get(a.card_id)!, now) - dueAt(states.get(b.card_id)!, now) : 0));
  const presented=ready.findIndex(t=>t.card_id===session.presented_card_id);
  if(presented>0)ready.unshift(...ready.splice(presented,1));
  return { ...session, targets, queue: ready.map(t => t.card_id), completed_at: session.completed_at ?? (!ready.length && !waiting.length && !blocked ? now : null) };
}
export function scheduledStatus(session: StudySession, snapshot: StudySnapshot, now: number) {
  const hidden=new Set(snapshot.cards.filter(c=>c.hidden).map(c=>c.id));
  const visibleTargets=session.targets.filter(t=>!hidden.has(t.card_id)||t.easy_at!=null);
  const states = new Map(snapshot.states.map(s => [s.id, s]));
  const waits = visibleTargets.filter(t => !t.skipped && t.easy_at == null).flatMap(t => {
    const state = states.get(t.card_id); return state && isShortStep(state, now) && dueAt(state, now) > now ? [dueAt(state, now)] : [];
  });
  return { blocked:visibleTargets.filter(t=>!t.skipped&&t.easy_at==null&&states.get(t.card_id)?.conflict).length, waiting: waits.length, nextDue: waits.length ? Math.min(...waits) : null,
    slots: visibleTargets.filter(t => t.counts_toward_limit !== false).length,
    completed: visibleTargets.filter(t => t.easy_at != null).length };
}
export function practiceCards(snapshot: StudySnapshot) {
  const states = new Map(snapshot.states.map(s => [s.id, s]));
  return eligible(snapshot, states, true).filter(c => (states.get(c.id)!.fsrs?.state === State.Review || states.get(c.id)!.fsrs?.state === State.Relearning) || states.get(c.id)!.learned_at != null);
}
