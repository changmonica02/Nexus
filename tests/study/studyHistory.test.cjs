require("../loadStudy.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { fixture } = require("../fixtures/studyStyleRepository.cjs");
const { createStudyEvent, emptyStudyState, State } = require("../../src/features/study/studyFSRS.ts");
const { defaultStudyStyle } = require("../../src/features/study/studyStyles.ts");
const { scheduledCounts } = require("../../src/features/study/scheduledStudy.ts");
const { isHistoryDue, selectStudyHistory, studyHistoryRows } = require("../../src/features/study/studyHistory.ts");

test("history uses genuine post-answer memory and marks only the effective due event", async () => {
  const first = await fixture(2);
  const second = await fixture();
  try {
    const [card, legacy] = (await first.repo.readDeck("deck")).cards;
    const style = { ...defaultStudyStyle(null), scheduling_method: "fixed", interval_version: 2 };
    const start = Date.UTC(2026, 10, 1);
    const record = (before, id, time, rating, source = card, method = style) =>
      createStudyEvent(source, before, "review", time, "device", id, rating, "scheduled", method);
    const again = record(emptyStudyState(card), "again", start, 1);
    const recovered = record(again.after, "out-of-box", start + 1000, 3);
    const fuzzy = record(recovered.after, "fuzzy", start + 2000, 3);
    const remembered = record(fuzzy.after, "remembered", start + 3000, 3);
    const oldReview = createStudyEvent(legacy, emptyStudyState(legacy), "review", start + 4000, "device", "legacy", 1);
    const originals = [again, recovered, fuzzy, remembered, oldReview];
    for (const event of originals) await first.db.put("study_events", event);
    for (const event of [remembered, oldReview]) await first.db.put("study_states", event.after);
    await second.repo.mergeRemote(await first.repo.exportData());
    const snapshot = await second.repo.readScheduledDeck("deck");
    const events = await second.repo.readHistory("deck", Infinity);
    const rows = studyHistoryRows(events, snapshot.cards, snapshot.states);
    const byId = Object.fromEntries(rows.map(row => [row.event.id, row]));
    assert.deepEqual(originals.map(event => byId[event.id].memory), ["forgotten", "forgotten", "fuzzy", "general", "forgotten"]);
    assert.equal(byId["out-of-box"].event.after.fixed.in_forgotten_box, false);
    assert.equal(byId.fuzzy.currentDue, null);
    assert.equal(byId.remembered.currentDue, remembered.after.fixed.due);
    assert.deepEqual(selectStudyHistory(rows, "due", "all").slice(0, 2).map(row => row.event.id), ["legacy", "remembered"]);
    assert.deepEqual(selectStudyHistory(rows, "oldest", "forgotten").map(row => row.event.id), ["again", "out-of-box", "legacy"]);
    assert.deepEqual(selectStudyHistory(rows, "newest", "fuzzy").map(row => row.event.id), ["fuzzy"]);
    assert.equal(isHistoryDue(byId.remembered, remembered.after.fixed.due - 1), false);
    assert.equal(isHistoryDue(byId.remembered, remembered.after.fixed.due), true);
    assert.equal(isHistoryDue(byId.fuzzy, Number.MAX_SAFE_INTEGER), false);
    assert.deepEqual(events.find(event => event.id === "fuzzy"), fuzzy);
  } finally { await first.close(); await second.close(); }
});

test("home counts all eligible due schedules once, independent of open sessions and batch limits", () => {
  const now = Date.UTC(2026, 10, 1);
  const snapshot = { cards: [], states: [], events: [], sessions: [{ queue: ["due0"] }],
    settings: { review_limit: 1, new_limit: 1, new_pause_threshold: 1 } };
  const append = (id, state, card = {}) => {
    const info = { id, front: id, back: "字", deck_id: "deck", owner_id: null, ...card };
    snapshot.cards.push(info);
    snapshot.states.push({ ...emptyStudyState(info), ...state });
  };
  for (let index = 0; index < 211; index++) append("due" + index, { legacy_due_at: now });
  append("short due", { scheduling_method: "fixed", fixed: { due: now, last_review: now - 1, generation: 0, state: State.Relearning } });
  append("short upcoming", { scheduling_method: "fixed", fixed: { due: now + 1, last_review: now, generation: 0, state: State.Learning } });
  append("introduced", { introduced_at: now, head: "introduction" });
  append("new", {});
  append("future", { legacy_due_at: now + 1 });
  append("hidden", { legacy_due_at: now }, { hidden: true });
  append("invalid", { legacy_due_at: now }, { back: "" });
  append("deleted", { legacy_due_at: now }, { deleted_at: now });
  append("conflict", { legacy_due_at: now, conflict: true });
  assert.deepEqual(scheduledCounts(snapshot, now), { new: 1, learning: 2, review: 212 });
  assert.deepEqual(scheduledCounts(snapshot, now + 1), { new: 1, learning: 1, review: 214 });
});
