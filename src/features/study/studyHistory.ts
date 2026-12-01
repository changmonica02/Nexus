import { binaryState, type StudyCard, type StudyEvent, type StudyState } from "./studyFSRS";
import { effectiveEvent } from "./studyReliability";
import { effectiveReviewDue } from "./scheduledStudy";

export type HistoryOrder = "due" | "newest" | "oldest";
export type HistoryMemory = "all" | ReturnType<typeof binaryState>["level"];

export function studyHistoryRows(events: StudyEvent[], cards: StudyCard[], states: StudyState[]) {
  const visible = new Set(cards.filter(card =>
    card.deleted_at == null && !card.hidden && card.front.trim() && card.back.trim()).map(card => card.id));
  const byCard = new Map(states.map(state => [state.id, state]));
  return events.map(event => {
    const after = effectiveEvent(event).after;
    const latest = byCard.get(event.card_id);
    const currentDue = latest && visible.has(event.card_id) && latest.generation === after.generation &&
      latest.head === event.id ? effectiveReviewDue(latest) : null;
    return { event, memory: binaryState(after).level, historicalDue: effectiveReviewDue(after), currentDue };
  });
}

export function isHistoryDue({ currentDue }: { currentDue: number | null }, now: number) {
  return currentDue !== null && currentDue <= now;
}

export function selectStudyHistory(rows: ReturnType<typeof studyHistoryRows>, order: HistoryOrder, memory: HistoryMemory) {
  return rows.filter(row => memory === "all" || row.memory === memory).sort((a, b) => {
    if (order === "due") {
      const first = a.currentDue ?? Infinity;
      const second = b.currentDue ?? Infinity;
      if (first !== second) return first < second ? -1 : 1;
    }
    return (order === "oldest" ? a.event.at - b.event.at : b.event.at - a.event.at) || a.event.id.localeCompare(b.event.id);
  });
}
