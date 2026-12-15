import {binaryReviewTransition,progressiveBinaryReviewTransition,binaryIntervalSeconds,legacyBinaryReviewState,type MemoryLevel,type BinaryResponse,type BinaryIntervals} from './binaryReviewPolicy';
import {defaultIntervalSettings,type StudyStyle,type FixedIntervals,type ScheduleMethod,type IntervalSettings} from './studyStyles';
import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade, type ReviewLog } from "ts-fsrs";
import type { StudyItem } from "../../lib/types";
import type { StudySession } from "./studySessions";

export const STUDY_ENGINE = "ts-fsrs@5.4.2/FSRS-6";
export const STUDY_PARAMETERS = generatorParameters({ request_retention: 0.90, enable_short_term: true, learning_steps: ["10m"], relearning_steps: ["10m"] });
export const studyScheduler = fsrs(STUDY_PARAMETERS);
export { Rating, State };
export type { Grade };
export type StoredFSRS = Omit<Card, "due" | "last_review"> & { due: number; last_review?: number };
export interface FixedReviewLog {method:"fixed";rating:Grade;review:number;due:number;interval_seconds:number;state_before:State;state_after:State}
export interface IntervalReviewLog extends Omit<FixedReviewLog,"method"> {method:"interval";version:1;group:"general"|"forgotten"}
export interface BinaryReviewLog extends Omit<FixedReviewLog,"method"> {method:"binary";version:2|3;group:MemoryLevel}
export type StoredReviewLog = Omit<ReviewLog, "due" | "review"> & { due: number; review: number };

export interface StudyCard {
  hidden?: boolean;
  hidden_changed_at?: number;
  official_custom?: boolean;
  official_source_entry_id?: string;
  official_pack_id?: string;
  official_pack_version?: number;
  dictionary_entry_id?: string;
  official_level?: number;
  id: string; deck_id: string; owner_id: string | null;
  front: string; back: string; direction: "en-zh"; sort_order: number;
  content_revision: number; created_at: number; updated_at: number; deleted_at: number | null;
  legacy?: { item: StudyItem; migrated_at: number; schema: 1 };
  migration_only?: boolean;
}
export interface StudyState {
  cleared_at?: number;
  id: string; deck_id: string; owner_id: string | null;
  scheduling_method?:ScheduleMethod;
  fixed?:{state:State;due:number;last_review:number;generation:number;memory_level?:MemoryLevel;in_forgotten_box?:boolean;consecutive_known?:number};
  fsrs: StoredFSRS | null; legacy_due_at: number | null;
  introduced_at: number | null; head: string | null; generation: number;
  conflict: boolean;
  learned_at?: number | null;
  legacy_test_reset?: boolean;
  resolution_id?:string;
  ambiguity?: {device:StudyState|null;cloud:StudyState|null;candidates:StudyState[];event_version:number;state_version:number;pending?:boolean};
}
export interface StudySettings {
  official_pack_id?: string;
  official_pack_version?: number;
  id: string; owner_id: string | null; new_limit: number;
  direction_confirmed: boolean; updated_at: number; schema: 2;
  record_type?:"style";style?:StudyStyle;style_id?:string;style_version?:1;style_migration_notice?:boolean;
  scheduling_method?:ScheduleMethod;fixed_intervals?:FixedIntervals;
  configured?: boolean;
  review_limit?: number;
  new_pause_threshold?: number;
  study_mode?: "scheduled" | "endless";
  card_order?: "new-first" | "mixed" | "review-first";
  review_order?: "due" | "retrievability" | "random";
  sort_mode?: "custom" | "az";
  quiz_direction?: "zh-en" | "en-zh";
}
export interface StudyEvent {
  projection?: StudyProjection;
  id: string; card_id: string; deck_id: string; owner_id: string | null;
  kind: "review" | "introduce" | "reset"; at: number; local_day: string;
  device_id: string; parent: string | null; before: StudyState; after: StudyState;
  rating: Grade | null; log: StoredReviewLog | FixedReviewLog | IntervalReviewLog | BinaryReviewLog | null;
  engine: typeof STUDY_ENGINE | "nexus-fixed@1" | "nexus-interval@1" | "nexus-binary@2" | "nexus-binary@3"; parameters: typeof STUDY_PARAMETERS | {fixed_intervals:FixedIntervals} | {intervals:IntervalSettings;version:1} | {version:2|3;binary_intervals?:BinaryIntervals};
  scheduling_method?:ScheduleMethod;style_snapshot?:StudyStyle;method_transition?:string;
  content_revision: number; question: string; answer: string;
  session_id?: string;
  source?: "daily_initialization" | "daily_learning" | "free_review" | "legacy_test_reset" | "scheduled";
  session_rating?: Grade;
}
export interface StudyProjection {
  cleared_at: number;
  parent: string | null;
  before: StudyState;
  after: StudyState;
  log: StudyEvent['log'];
  method_transition?: string;
}
export interface StudyClear {owner_id:string;deck_id:string;cleared_at:number;operation_id:string}
export interface StudySnapshot { cards: StudyCard[]; states: StudyState[]; events: StudyEvent[]; settings: StudySettings; sessions?: StudySession[] }
export interface StudyBackup { cards: StudyCard[]; states: StudyState[]; events: StudyEvent[]; settings: StudySettings[]; sessions?: StudySession[]; clears?:StudyClear[]; recovery_events?:StudyEvent[] }
export function activeFixed(s:StudyState){return s.scheduling_method==="fixed"&&s.fixed?.generation===s.generation;}
export function sameStudyRecord(a:unknown,b:unknown):boolean {
  const canonical = (_key:string,value:unknown) => value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).sort(([x],[y])=>x.localeCompare(y))) : value;
  return JSON.stringify(a,canonical) === JSON.stringify(b,canonical);
}
export type StudyOperation = (
  | { id:string;owner_id:string|null;kind:'resolution';value:{id:string;owner_id:string|null;card_id:string;event_version:number;state_version:number;choice:StudyState|null;relearn:boolean;cleared_at?:number} }
  | { id: string; owner_id: string | null; kind: "card"; value: StudyCard }
  | { id: string; owner_id: string | null; kind: "settings"; value: StudySettings }
  | { id: string; owner_id: string | null; kind: "seed"; value: StudyState }
  | { id: string; owner_id: string | null; kind: "session"; value: StudySession }
  | { id: string; owner_id: string | null; kind: "event"; value: StudyEvent }) & { initial?: boolean; session?: StudySession; restore?: boolean };

export function localStudyDay(now: number): string {
  const date = new Date(now);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
export function emptyStudyState(card: StudyCard): StudyState {
  return { id: card.id, deck_id: card.deck_id, owner_id: card.owner_id, fsrs: null,
    legacy_due_at: card.legacy?.item.daily_due_at ?? null,
    introduced_at: card.legacy?.item.daily_introduced_at ?? null, head: null, generation: 0, conflict: false };
}
export function serializeFSRS(card: Card): StoredFSRS {
  return { ...card, due: card.due.getTime(), last_review: card.last_review?.getTime() };
}
export function schedulerCard(state: StudyState, now: number): Card {
  // Legacy due is an eligibility gate, never invented FSRS memory/history.
  return state.fsrs ? { ...state.fsrs, due: new Date(state.fsrs.due), last_review: state.fsrs.last_review == null ? undefined : new Date(state.fsrs.last_review) } : createEmptyCard(new Date(now));
}
/** Preserve actual old due/memory; classify only real learning/relearning states as forgotten. */
export function forgottenStudyState(state:StudyState):boolean {
 const card=activeFixed(state)?state.fixed:state.fsrs;
 return !!card&&card.last_review!=null&&(card.state===State.Learning||card.state===State.Relearning);
}
export function binaryState(state:StudyState) {
 const fixed=activeFixed(state)?state.fixed:undefined;
 return fixed?.memory_level && typeof fixed.in_forgotten_box==="boolean" ? {level:fixed.memory_level,inForgottenBox:fixed.in_forgotten_box}:legacyBinaryReviewState(forgottenStudyState(state));
}
export function intervalSeconds(state:StudyState,style:StudyStyle,rating:Grade):number {
 if(![1,2,3].includes(rating))throw Error('Invalid interval response');
 return (style.intervals??defaultIntervalSettings())[forgottenStudyState(state)?'forgotten':'general'][rating-1];
}
export function previewStudy(state: StudyState, now: number,style?:StudyStyle) {
  if(style?.interval_version===3)return Object.fromEntries([1,3].map(r=>[r,{card:{due:new Date(now+progressiveBinaryReviewTransition({...binaryState(state),consecutiveKnown:activeFixed(state)?state.fixed?.consecutive_known:undefined},r as BinaryResponse,style.binary_intervals).seconds*1000)}}])) as Record<Grade,{card:{due:Date}}>;
  if(style?.interval_version===2)return Object.fromEntries([1,3].map(r=>[r,{card:{due:new Date(now+binaryIntervalSeconds(binaryState(state).level,r as BinaryResponse,style.binary_intervals)*1000)}}])) as Record<Grade,{card:{due:Date}}>;
  if(style?.interval_version===1)return Object.fromEntries([1,2,3].map(r=>[r,{card:{due:new Date(now+intervalSeconds(state,style,r as Grade)*1000)}}])) as Record<Grade,{card:{due:Date}}>;
  if(style?.scheduling_method==="fixed")return Object.fromEntries([1,2,3,4].map(r=>{const event=createStudyEvent({id:state.id,deck_id:state.deck_id,owner_id:state.owner_id,front:"",back:"",content_revision:0} as StudyCard,state,"review",now,"preview","preview",r as Grade,"scheduled",style);return [r,{card:{due:new Date(event.after.fixed!.due)}}];})) as Record<Grade,{card:{due:Date}}>;
  return studyScheduler.repeat(schedulerCard(state, now), new Date(now));
}
export function createStudyEvent(card: StudyCard, state: StudyState, kind: StudyEvent["kind"], now: number, device: string, id: string, rating: Grade | null = null, source?: StudyEvent["source"], style?:StudyStyle): StudyEvent {
  if (state.conflict) throw new Error("此卡有跨裝置排程衝突，紀錄已保留，請先處理衝突。");
  const previousMethod=activeFixed(state)?"fixed":state.fsrs?"fsrs":undefined;
  let after: StudyState = { ...state, head: id };
  let log: StoredReviewLog | FixedReviewLog | IntervalReviewLog | BinaryReviewLog | null = null;
  if(kind==='review'&&(style?.interval_version===2||style?.interval_version===3)){
    const previous=binaryState(state);
    const progressive=style.interval_version===3?progressiveBinaryReviewTransition({...previous,consecutiveKnown:activeFixed(state)?state.fixed?.consecutive_known:undefined},rating as BinaryResponse,style.binary_intervals):undefined;
    const result=progressive??binaryReviewTransition(previous,rating as BinaryResponse,style.binary_intervals);
    const before=activeFixed(state)?state.fixed!.state:forgottenStudyState(state)?State.Relearning:state.fsrs!=null||state.legacy_due_at!=null||state.learned_at!=null?State.Review:State.New;
    const next=result.inForgottenBox?State.Relearning:State.Review;
    after={...after,scheduling_method:'fixed',fixed:{state:next,due:now+result.seconds*1000,last_review:now,generation:state.generation,memory_level:result.level,in_forgotten_box:result.inForgottenBox,...(progressive?{consecutive_known:progressive.consecutiveKnown}:{})},legacy_due_at:null};
    log={method:'binary',version:style.interval_version,group:previous.level,rating:rating!,review:now,due:after.fixed!.due,interval_seconds:result.seconds,state_before:before,state_after:next};
    if(next===State.Review)after.learned_at??=now;
  } else if(kind==='review'&&style?.interval_version===1){
    const seconds=intervalSeconds(state,style,rating!);
    const before=activeFixed(state)?state.fixed!.state:forgottenStudyState(state)?State.Relearning:state.fsrs!=null||state.legacy_due_at!=null||state.learned_at!=null?State.Review:State.New;
    const next=rating===3?State.Review:State.Relearning;
    after={...after,scheduling_method:'fixed',fixed:{state:next,due:now+seconds*1000,last_review:now,generation:state.generation},legacy_due_at:null};
    log={method:'interval',version:1,group:forgottenStudyState(state)?'forgotten':'general',rating:rating!,review:now,due:after.fixed!.due,interval_seconds:seconds,state_before:before,state_after:next};
    if(next===State.Review)after.learned_at??=now;
  } else if (kind === "review" && style?.scheduling_method==="fixed") {
    if (![1,2,3,4].includes(rating!))throw Error("Invalid fixed rating");
    const phase=activeFixed(state)?state.fixed!.state:state.fsrs?.state??(state.learned_at!=null||state.legacy_due_at!=null?State.Review:State.New);
    const group=phase===State.Review?"review":phase===State.Relearning?"relearning":"new";
    const next=phase===State.Review?(rating===Rating.Again?State.Relearning:State.Review):(rating!>=Rating.Good?State.Review:phase===State.Relearning?State.Relearning:State.Learning);
    after={...after,scheduling_method:"fixed",fixed:{state:next,due:now+style.fixed_intervals[group][rating!-1]*1000,last_review:now,generation:state.generation},legacy_due_at:null};
    log={method:"fixed",rating:rating!,review:now,due:after.fixed!.due,interval_seconds:style.fixed_intervals[group][rating!-1],state_before:phase,state_after:next};
    if(next===State.Review)after.learned_at??=now;
  } else if (kind === "review") {
    if (![Rating.Again, Rating.Hard, Rating.Good, Rating.Easy].includes(rating!)) throw new Error("無效評分");
    const result = studyScheduler.next(schedulerCard(state, now), new Date(now), rating!);
    after = { ...after, fsrs: serializeFSRS(result.card), legacy_due_at: null };
    if(style||state.scheduling_method)after.scheduling_method="fsrs";
    log = { ...result.log, due: result.log.due.getTime(), review: result.log.review.getTime() };
  } else if (kind === "introduce") {
    after.introduced_at = now;
    // Legacy exposure alone is not daily-learning graduation.
    if (source === "daily_learning") after.learned_at = now;
  } else {
    delete after.fixed;delete after.scheduling_method;
    after = { ...after, fsrs: null, legacy_due_at: null, introduced_at: null, learned_at: null, generation: state.generation + 1 };
  }
  return { id, card_id: card.id, deck_id: card.deck_id, owner_id: card.owner_id, kind, at: now,
    local_day: localStudyDay(now), device_id: device, parent: state.head, before: structuredClone(state), after,
    rating, log, engine: kind==="review"&&style?.interval_version===3?"nexus-binary@3":kind==="review"&&style?.interval_version===2?"nexus-binary@2":kind==="review"&&style?.interval_version===1?"nexus-interval@1":kind==="review"&&style?.scheduling_method==="fixed"?"nexus-fixed@1":STUDY_ENGINE, parameters: kind==="review"&&(style?.interval_version===2||style?.interval_version===3)?{version:style.interval_version,...(style.binary_intervals?{binary_intervals:structuredClone(style.binary_intervals)}:{})}:kind==="review"&&style?.interval_version===1?{intervals:structuredClone(style.intervals??defaultIntervalSettings()),version:1}:kind==="review"&&style?.scheduling_method==="fixed"?{fixed_intervals:structuredClone(style.fixed_intervals)}:structuredClone(STUDY_PARAMETERS),
    content_revision: card.content_revision, question: card.front, answer: card.back,
    ...(source ? { source } : {}),
    ...(kind==="review"&&style?{scheduling_method:style.scheduling_method,style_snapshot:structuredClone(style),...(previousMethod&&previousMethod!==style.scheduling_method?{method_transition:style.scheduling_method==="fsrs"?(state.fsrs?"resume-preserved-fsrs-memory":"initialize-from-real-answer-without-estimated-memory"): "retain-fsrs-memory-use-fixed-state"}:{})}: {}) };
}
