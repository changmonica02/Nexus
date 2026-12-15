"use client";

import { OutlinedField } from "../../../components/OutlinedField";
import { useEffect, useMemo, useState } from "react";
import { useLanguage } from "../../../lib/LanguageContext";
import type { StudyEvent, StudySnapshot } from "../studyFSRS";
import { isHistoryDue, selectStudyHistory, studyHistoryRows, type HistoryMemory, type HistoryOrder } from "../studyHistory";

const pageSize = 50;
const control = "min-h-11 rounded border border-[var(--color-border)] bg-[var(--color-bg)] px-2";

export default function StudyReviewHistory({ events, snapshot }: { events: StudyEvent[] | null; snapshot: StudySnapshot }) {
  const { t, language } = useLanguage();
  const [order, setOrder] = useState<HistoryOrder>("newest");
  const [memory, setMemory] = useState<HistoryMemory>("all");
  const [dueOnly, setDueOnly] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const [legacyLimit, setLegacyLimit] = useState(0);
  const [now, setNow] = useState(Date.now);
  const date = useMemo(() => new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }), [language]);
  useEffect(() => {
    const refresh = () => setNow(Date.now());
    const timer = window.setInterval(refresh, 1000);
    window.addEventListener("nexus-study-changed", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("nexus-study-changed", refresh); };
  }, []);
  const history = useMemo(() => events ? studyHistoryRows(events, snapshot.cards, snapshot.states) : [],
    [events, snapshot.cards, snapshot.states]);
  const legacy = useMemo(() => snapshot.states.some(state => state.cleared_at) ? [] :
    snapshot.cards.filter(card => card.deleted_at == null && card.legacy), [snapshot.cards, snapshot.states]);
  const rows = useMemo(() => selectStudyHistory(history, order, memory), [history, order, memory]);
  const filtered = dueOnly ? rows.filter(row => isHistoryDue(row, now)) : rows;
  const memoryLabel = (value: HistoryMemory) => t("study.historyMemory." + value);
  return <section className="mx-auto max-w-3xl">
    <div className="mb-3 flex flex-wrap items-end gap-3">
      <OutlinedField className="grid min-w-32 gap-1 text-sm" label={t("study.historySort")}><select aria-label={t("study.historySort")} className={control} value={order} onChange={event => { setOrder(event.target.value as HistoryOrder); setLimit(pageSize); }}>
          {(["due", "newest", "oldest"] as const).map(value => <option key={value} value={value}>{t("study.historySort." + value)}</option>)}
        </select>
      </OutlinedField>
      <OutlinedField className="grid min-w-32 gap-1 text-sm" label={t("study.historyMemory")}><select aria-label={t("study.historyMemory")} className={control} value={memory} onChange={event => { setMemory(event.target.value as HistoryMemory); setLimit(pageSize); }}>
          {(["all", "forgotten", "fuzzy", "general"] as const).map(value => <option key={value} value={value}>{memoryLabel(value)}</option>)}
        </select>
      </OutlinedField>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input type="checkbox" checked={dueOnly} onChange={event => { setDueOnly(event.target.checked); setLimit(pageSize); }}/>
        {t("study.historyDueOnly")}
      </label>
    </div>
    <p className="mb-3 text-xs opacity-65">{t("study.historyHint")}</p>
    {events === null ? <p role="status">{t("study.loadingCards")}</p> : filtered.length === 0 ? <p>{t("study.historyEmpty")}</p> :
      <ul className="divide-y divide-[var(--color-border)]">
        {filtered.slice(0, limit).map(({ event, memory, currentDue, historicalDue }) => {
          const rating = event.session_rating ?? event.rating;
          const binary = event.engine === "nexus-interval@1" || event.engine === "nexus-binary@2" || event.engine === "nexus-binary@3";
          const answer = rating == null ? "—" : binary && (rating === 1 || rating === 3) ? t("interval.response" + rating) : t("study.historyRating." + rating);
          return <li key={event.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="min-w-0 break-words">{event.question} → {event.answer}</strong>
              {isHistoryDue({ currentDue }, now) && <span className="rounded bg-amber-500/15 px-2 py-1 font-semibold">{t("study.historyDue")}</span>}
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-4">
              <div><dt className="opacity-65">{t("study.historyResult")}</dt><dd>{answer}{event.source === "daily_initialization" && <span className="block text-xs opacity-65">{t("study.historyInitialized")}</span>}</dd></div>
              <div><dt className="opacity-65">{t("study.historyMemory")}</dt><dd>{memoryLabel(memory)}</dd></div>
              <div><dt className="opacity-65">{t("study.historyAnsweredAt")}</dt><dd>{date.format(event.at)}</dd></div>
              <div><dt className="opacity-65">{t("study.historyNext")}</dt><dd>{historicalDue === null ? "—" : date.format(historicalDue)}</dd></div>
            </dl>
            {currentDue !== null && currentDue !== historicalDue && <p className="mt-1">{t("study.historyCurrentDue")} {date.format(currentDue)}</p>}
          </li>;
        })}
      </ul>}
    {filtered.length > limit && <button className={control + " mt-3"} onClick={() => setLimit(n => n + pageSize)}>{t("study.historyMore")}</button>}
    {!!legacy.length && <details className="mt-5" onToggle={event => setLegacyLimit(event.currentTarget.open ? pageSize : 0)}>
      <summary className="min-h-11 cursor-pointer">{t("study.historyLegacy")}</summary>
      <ul>{legacy.slice(0, legacyLimit).map(card => <li key={card.id} className="py-2 text-sm">
        {card.front} · {t("study.historyLegacyCount", { count: card.legacy!.item.review_count })} · {t("study.historyNext")}{" "}
        {card.legacy!.item.daily_due_at ? date.format(card.legacy!.item.daily_due_at) : "—"}
      </li>)}</ul>
      {legacy.length > legacyLimit && legacyLimit > 0 && <button className={control} onClick={() => setLegacyLimit(n => n + pageSize)}>{t("study.historyMore")}</button>}
    </details>}
  </section>;
}
