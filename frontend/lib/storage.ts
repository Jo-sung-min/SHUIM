"use client";

import { CATEGORIES, CUSTOM_MAX, Category, CategoryId, MemoCat, isCustomCategory } from "./categories";
import { Section, clearGuestImport, installSyncHooks, pushRecords, stageGuestImport, startGuestImport } from "./records-sync";

/**
 * 저장 위치: 화면은 언제나 localStorage(계정별 키)를 동기적으로 읽고 쓴다.
 * 로그인한 계정이면 그 위에 서버(/api/records)를 얹는다 — 페이지를 열 때 서버에서 받아 덮어쓰고(syncRecords), 쓸 때마다 서버로 보낸다.
 * 익명 상태는 예전처럼 이 기기에만 남는다. 브리핑·칭찬·점검 캐시와 알림 읽음 시각은 기기별 캐시라 서버로 보내지 않는다.
 */
export { syncRecords, flushRecords, resetRecordsSync } from "./records-sync";

/* ---------- 기록(점수+메모) ---------- */

export interface CategoryEntry {
  score: number; // 오늘 위치: -5 ~ +5 (어제 위치 + 오늘 고른 변화, 범위 밖이면 끝에서 멈춤)
  delta?: number; // 오늘 고른 "어제보다" 변화: -3 ~ +3 (입력 UI용, 없으면 score 차이로 계산)
  note: string;
}

export type DayRecord = Partial<Record<CategoryId, CategoryEntry>>;
export type Journal = Record<string, DayRecord>; // key: YYYY-MM-DD

/* ---------- 오늘 한 행동 ---------- */

export interface DayLog {
  did: string[]; // 오늘 한 행동 (짧은 문구)
}
export type LogBook = Record<string, DayLog>;

/* ---------- 메모 ---------- */

export interface Memo {
  id: string;
  cat: MemoCat;
  text: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

/* ---------- 목표 ---------- */

export interface GoalStep {
  id: string;
  text: string;
  done: boolean;
}

export interface Goal {
  id: string;
  title: string;
  cat: MemoCat;
  why: string; // 왜 이 목표인지 (선택)
  steps: GoalStep[];
  due?: string; // YYYY-MM-DD
  createdAt: number;
  doneAt?: number;
}

/* ---------- 일정 ---------- */

export interface ScheduleItem {
  id: string;
  date: string; // YYYY-MM-DD
  time?: string; // HH:mm
  title: string;
  cat: MemoCat;
  done: boolean;
}

/* ---------- 오늘의 나 브리핑 ---------- */

export interface BriefingData {
  headline: string;
  momentum: { direction: "up" | "flat" | "down"; text: string };
  highlights: string[];
  today: { schedule: string; goals: string };
  nextStep: string;
  question: string;
}

export interface Briefing {
  date: string;
  contextVersion?: number;
  generatedAt: number;
  source: "ai" | "local";
  crisis: boolean;
  data: BriefingData;
}

/* ---------- 나를 칭찬하기 / 사랑하기 ---------- */

export type MomentMode = "praise" | "love";

export interface MomentData {
  title: string;
  lines: string[];
  closing: string;
}

export interface MomentQuote {
  id: string;
  text: string;
  author: string;
  source: string;
  sourceUrl: string;
  theme: string;
  kind: "paraphrase" | "translation";
}

export interface Moment {
  date: string;
  contextVersion?: number;
  mode: MomentMode;
  generatedAt: number;
  source: "ai" | "local";
  crisis: boolean;
  data: MomentData;
  quote?: MomentQuote;
}

/* ---------- 메모로 나를 점검하기 ---------- */

export interface ReviewData {
  headline: string;
  cautions: { past: string; now: string; note: string }[];
  changes: string[];
  growth: string;
  question: string;
}

export interface Review {
  date: string;
  contextVersion?: number;
  generatedAt: number;
  source: "ai" | "local";
  crisis: boolean;
  data: ReviewData;
}

/* ---------- 키 & 공통 ---------- */

const K = {
  journal: "maeum-accel:v1",
  log: "maeum-accel:log:v1",
  memos: "maeum-accel:memos:v1",
  goals: "maeum-accel:goals:v1",
  schedule: "maeum-accel:schedule:v1",
  briefing: "maeum-accel:briefing:v1",
  moments: "maeum-accel:moments:v1",
  review: "maeum-accel:review:v1",
  profile: "maeum-accel:profile:v1",
  notif: "maeum-accel:notif:v1",
  cats: "maeum-accel:cats:v1",
  catOrder: "maeum-accel:cat-order:v1",
  steps: "maeum-accel:steps:v1",
} as const;
/** 계정과 무관하게 기기 전체에서 공유하는 키 (커뮤니티 샘플 세계, 프롬프트, 계정 목록, 세션) */
export const SESSION_KEY = "maeum-accel:session:v1";
export const PROMPTS_KEY = "maeum-accel:prompts:v1";

/** 로그인한 계정 id (없으면 null = 게스트) */
export function sessionUserId(): string | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? ((JSON.parse(raw) as { userId?: string }).userId ?? null) : null;
  } catch {
    return null;
  }
}

/** Called only after successful server account deletion; never enqueues a new server write. */
export function clearAccountCache(userId: string | null) {
  if (userId) clearGuestImport(userId);
  try {
    for (const key of Object.values(K)) {
      const accountKey = userId ? `${key}:${userId}` : key;
      const cached = window.localStorage.getItem(accountKey);
      // Remove matching guest source copies, but preserve unrelated guest records on shared devices.
      if (userId && cached !== null && cached === window.localStorage.getItem(key)) window.localStorage.removeItem(key);
      window.localStorage.removeItem(accountKey);
    }
    if (userId) window.localStorage.removeItem(`maeum-accel:dirty:v1:${userId}`);
    window.localStorage.removeItem(PROMPTS_KEY);
  } catch { /* Browser storage may be unavailable. */ }
}

/**
 * 이 기기 저장소 정리 (로그아웃·계정 삭제 뒤).
 * 로그아웃(scope "logout") — 서버에 있는 개인 기록의 사본(기록·메모·목표·일정·카테고리, 다시 로그인하면 서버에서 받는다),
 *   그 기록으로 만든 AI 결과(briefing·moments·review), 이름·전화번호 사본(profile), 못 보낸 표시(dirty)·게스트 이전 보관본만 지운다.
 *   서버에 없는 이 기기만의 것 — 작은 한 걸음(steps)·돌보기(care-*)·모루 방(moru:*)·바닷가 캐릭터 등 — 은 남긴다 (지우면 되찾을 수 없다).
 * 계정 삭제(scope "deleted") — 계정 이름이 붙은 localStorage 키(`…:<userId>`)를 모두 지운다.
 * 두 경우 모두 sessionStorage 는 기기 표시(DEVICE_SESSION_KEYS)만 남기고 지운다: 화면 위치·목록 사본(sorow:scroll:*), 글 초안(sorow:draft:*) 등.
 * 늘 남기는 것 — 기기 설정: 화면 모드(sorow:theme), 소리·음악 설정, 바닷가 보기, 스플래시, 안드로이드 앱 표시, 계정 없는 게스트 기록.
 * Cache Storage 에는 오프라인 안내 화면만 있어(public/sw.js) 지울 계정 데이터가 없다.
 */
const DEVICE_SESSION_KEYS = new Set(["sorow:android-app", "sorow:splash-seen"]);
const LOGOUT_CLEAR_KEYS = [K.journal, K.log, K.memos, K.goals, K.schedule, K.cats, K.catOrder, K.briefing, K.moments, K.review, K.profile, "maeum-accel:dirty:v1", "maeum-accel:guest-import:v1"];
export function clearAccountLocal(userId: string, scope: "logout" | "deleted" = "deleted") {
  if (!userId) return;
  const suffixes = [`:${userId}`, `:${encodeURIComponent(userId)}`];
  const logoutKeys = new Set(LOGOUT_CLEAR_KEYS.flatMap((base) => suffixes.map((suffix) => base + suffix)));
  try {
    const local = window.localStorage;
    for (let index = local.length - 1; index >= 0; index--) {
      const key = local.key(index);
      if (!key) continue;
      if (scope === "deleted" ? suffixes.some((suffix) => key.endsWith(suffix)) : logoutKeys.has(key)) local.removeItem(key);
    }
  } catch { /* 저장소를 쓸 수 없으면 그대로 */ }
  try {
    const session = window.sessionStorage;
    for (let index = session.length - 1; index >= 0; index--) {
      const key = session.key(index);
      if (key && !DEVICE_SESSION_KEYS.has(key)) session.removeItem(key);
    }
  } catch { /* 저장소를 쓸 수 없으면 그대로 */ }
}

/** 로그인 전(게스트)으로 이 기기에 쓴 기록이 있는지 — 로그인할 때 계정으로 옮길지 묻는 데 쓴다 */
export function hasGuestData(): boolean {
  try {
    for (const key of [K.journal, K.log, K.memos, K.goals, K.schedule, K.cats]) {
      const raw = window.localStorage.getItem(key);
      if (raw === null) continue;
      const value: unknown = JSON.parse(raw);
      if (Array.isArray(value) ? value.length > 0 : value && typeof value === "object" ? Object.keys(value).length > 0 : Boolean(value)) return true;
    }
  } catch { /* 읽을 수 없으면 없는 것으로 */ }
  return false;
}

/** 개인 데이터 키를 계정별로 분리. 게스트는 원래 키 그대로(기존 데이터 유지). */
function ns(key: string): string {
  const u = sessionUserId();
  return u ? `${key}:${u}` : key;
}

function readRaw<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeRaw(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장소 사용 불가 시 무시 (프로토타입) */
  }
}

/** 개인 데이터 (계정별) */
export const read = <T,>(key: string, fallback: T): T => readRaw(ns(key), fallback);
export const write = (key: string, value: unknown) => writeRaw(ns(key), value);
/** 기기 공유 데이터 (계정 무관) */
export const readShared = readRaw;
export const writeShared = writeRaw;

/**
 * 가입·로그인 직후: 게스트 데이터를 빈 계정별 저장 위치로 옮긴 뒤 원본을 소비한다.
 * 계정별 저장과 영속 import 보관을 확인한 데이터만 소비한다 (서버의 빈 부분만 채움 — POST /api/records/import).
 * 다른 계정의 다음 로그인에 이미 이전한 게스트 데이터가 다시 들어가면 안 된다.
 * 세션 키(SESSION_KEY)가 이미 새 계정으로 바뀐 뒤에 불러야 서버로 보내진다.
 */
export function adoptGuestData(userId: string) {
  if (!userId || sessionUserId() !== userId) return;
  const personal = [K.journal, K.log, K.memos, K.goals, K.schedule, K.briefing, K.moments, K.review, K.profile, K.notif, K.cats, K.catOrder, K.steps];
  const adopted = new Map<string, { raw: string; value: unknown }>();
  for (const key of personal) {
    if (sessionUserId() !== userId) break;
    try {
      const target = `${key}:${userId}`;
      const guest = window.localStorage.getItem(key);
      if (guest === null) continue;
      const value: unknown = JSON.parse(guest);
      const account = window.localStorage.getItem(target);
      if (account === null) window.localStorage.setItem(target, guest);
      // Never overwrite an existing account value or consume data whose write failed.
      if (window.localStorage.getItem(target) !== guest) continue;
      if (window.localStorage.getItem(key) !== guest) continue;
      adopted.set(key, { raw: guest, value });
    } catch { /* Keep the guest source when storage is unavailable or its data is invalid. */ }
  }
  const serverFields = { journal: K.journal, log: K.log, memos: K.memos, goals: K.goals, schedule: K.schedule, categories: K.cats, order: K.catOrder };
  const guest: Record<string, unknown> = {};
  for (const [field, key] of Object.entries(serverFields)) {
    const item = adopted.get(key);
    if (item) guest[field] = item.value;
  }
  const hasImport = Object.keys(guest).length > 0;
  if (sessionUserId() !== userId || (hasImport && !stageGuestImport(userId, guest))) return;
  // The account copy and its durable import are verified before any guest source is consumed.
  for (const [key, item] of adopted) {
    try {
      if (window.localStorage.getItem(key) === item.raw) window.localStorage.removeItem(key);
    } catch { /* The account-scoped copy and pending import remain available. */ }
  }
  if (hasImport && sessionUserId() === userId) startGuestImport(userId);
}

/* ---------- 서버 동기화 연결 ---------- */

/** GET /api/records 응답 = 개인 데이터 전체 (브리핑 캐시 같은 기기 캐시는 제외) */
interface Snapshot {
  journal: Journal;
  log: LogBook;
  memos: Memo[];
  goals: Goal[];
  schedule: ScheduleItem[];
  categories: Category[];
  order: string[];
}

installSyncHooks({
  userId: sessionUserId,
  sectionBody: (section: Section) => {
    switch (section) {
      case "journal": return { journal: loadJournal(), log: loadLog() };
      case "memos": return { memos: loadMemos() };
      case "goals": return { goals: loadGoals() };
      case "schedule": return { schedule: loadSchedule() };
      case "categories": return { categories: loadCustomCategories(), order: loadCategoryOrder() };
    }
  },
  apply: (raw: unknown) => {
    const s = (raw ?? {}) as Partial<Snapshot>;
    write(K.journal, s.journal ?? {});
    write(K.log, s.log ?? {});
    write(K.memos, s.memos ?? []);
    write(K.goals, s.goals ?? []);
    write(K.schedule, s.schedule ?? []);
    write(K.cats, s.categories ?? []);
    write(K.catOrder, s.order ?? []);
  },
});

export { uid, todayKey, addDays } from "./dates";
import { uid, todayKey, addDays } from "./dates";

/* ---------- 기록 ---------- */

export const loadJournal = () => read<Journal>(K.journal, {});
/** 기록 전체 교체 (샘플 채우기). 서버에는 오늘 한 행동(log)도 함께 보낸다 */
export function saveJournal(j: Journal) {
  write(K.journal, j);
  pushRecords(["journal"], "journal", "PUT", "/api/records", { journal: j, log: loadLog() });
}

/**
 * 하루치 저장(saveDay·saveDayLog)은 바뀐 쪽만 서버로 보낸다. 서버는 없는 쪽을 그대로 둔다 (PUT /api/records/journal/{date} 의 record·did 는 둘 다 선택).
 * 화면은 둘을 늘 함께 부르지만, 이 기기에 저장된 것과 같은 쪽은 쓰지도 보내지도 않는다 —
 * 화면을 오래 열어 둔 사이 다른 기기에서 남긴 그 날의 기록이나 한 일을, 건드리지도 않은 이 기기의 옛 값으로 덮지 않도록.
 * 둘은 같은 키라 대기 중에 연달아 부르면 한 요청({ record, did })으로 합쳐진다 (records-sync.ts 의 pushRecords).
 */
const sameStored = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** 하루치 기록(카테고리별 점수·메모). 빈 기록이면 그 날을 지운다. 서버에는 record 만 보낸다 */
export function saveDay(date: string, day: DayRecord) {
  const j = loadJournal();
  const next = Object.keys(day).length === 0 ? undefined : day;
  if (sameStored(j[date], next)) return;
  if (next) j[date] = next;
  else delete j[date];
  write(K.journal, j);
  pushRecords(["journal"], `journal:${date}`, "PUT", `/api/records/journal/${date}`, { record: day });
}

/** 연속 기록 일수 (오늘 또는 어제부터 거꾸로) */
export function streak(j: Journal, from = todayKey()): number {
  let d = j[from] ? from : addDays(from, -1);
  let n = 0;
  while (j[d]) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/* ---------- 오늘 한 행동 ---------- */

export const loadLog = () => read<LogBook>(K.log, {});
/** 그 날 한 일. 빈 목록이면 그 날을 지운다. 서버에는 did 만 보낸다 (saveDay 위의 설명) */
export function saveDayLog(date: string, log: DayLog) {
  const b = loadLog();
  if (sameStored(b[date]?.did ?? [], log.did)) return;
  if (log.did.length === 0) delete b[date];
  else b[date] = log;
  write(K.log, b);
  pushRecords(["journal"], `journal:${date}`, "PUT", `/api/records/journal/${date}`, { did: log.did });
}

/* ---------- 메모 ---------- */

export const loadMemos = () => read<Memo[]>(K.memos, []);
export function saveMemos(m: Memo[]) {
  write(K.memos, m);
  pushRecords(["memos"], "memos", "PUT", "/api/records/memos", m);
}

/* ---------- 목표 ---------- */

export const loadGoals = () => read<Goal[]>(K.goals, []);
export function saveGoals(g: Goal[]) {
  write(K.goals, g);
  pushRecords(["goals"], "goals", "PUT", "/api/records/goals", g);
}

export function goalProgress(g: Goal): number {
  if (g.doneAt) return 1;
  if (!g.steps.length) return 0;
  return g.steps.filter((s) => s.done).length / g.steps.length;
}

/* ---------- 일정 ---------- */

export const loadSchedule = () => read<ScheduleItem[]>(K.schedule, []);
export function saveSchedule(s: ScheduleItem[]) {
  write(K.schedule, s);
  pushRecords(["schedule"], "schedule", "PUT", "/api/records/schedule", s);
}

/* ---------- 브리핑 캐시 (하루 1개, 기기별) ---------- */

export const loadBriefing = () => read<Briefing | null>(K.briefing, null);
export const saveBriefing = (b: Briefing) => write(K.briefing, b);
export function clearBriefing() {
  try {
    window.localStorage.removeItem(ns(K.briefing));
  } catch {
    /* noop */
  }
}

/* ---------- 칭찬/사랑하기 캐시 (모드별 하루 1개) ---------- */

type MomentCache = Partial<Record<MomentMode, Moment>>;
// 정리·분석의 문맥 버전과 별개로, 칭찬·사랑의 작성 지침이 바뀌면 이전 답변만 건너뛴다.
const MOMENT_PROMPT_VERSION = 2;
type StoredMoments = { promptVersion: number; byCompanion: { moru?: MomentCache; kkomi?: MomentCache } };
function readStoredMoments(): StoredMoments {
  const saved = read<StoredMoments | null>(K.moments, null);
  return saved?.promptVersion === MOMENT_PROMPT_VERSION && saved.byCompanion
    ? saved : { promptVersion: MOMENT_PROMPT_VERSION, byCompanion: {} };
}
export function loadMoments(appearance?: string): MomentCache {
  return readStoredMoments().byCompanion[appearance === "kkomi" ? "kkomi" : "moru"] ?? {};
}
export function saveMoment(m: Moment, appearance?: string) {
  const saved = readStoredMoments();
  const key = appearance === "kkomi" ? "kkomi" : "moru";
  saved.byCompanion[key] = { ...saved.byCompanion[key], [m.mode]: m };
  write(K.moments, saved);
}
export function clearMoments() {
  try {
    window.localStorage.removeItem(ns(K.moments));
  } catch {
    /* noop */
  }
}

/* ---------- 점검 캐시 (하루 1개) ---------- */

export const loadReview = () => read<Review | null>(K.review, null);
export const saveReview = (r: Review) => write(K.review, r);

/* ---------- 내 정보 (이름·전화번호) ---------- */

export interface Profile {
  name: string;
  phone: string; // 숫자와 - 만
}
export const loadProfile = () => read<Profile>(K.profile, { name: "", phone: "" });
export const saveProfile = (p: Profile) => write(K.profile, { name: p.name.trim().slice(0, 20), phone: p.phone.replace(/[^0-9-]/g, "").slice(0, 14) });
/** 010-1234-5678 형태로 */
export function formatPhone(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length < 11) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

/* ---------- 알림 읽음 시각 ---------- */

/* ---------- 사용자 카테고리 (기록 점수용, 계정별) ---------- */
export const loadCustomCategories = () => read<Category[]>(K.cats, []).filter((c) => c && isCustomCategory(c.id));
export function saveCustomCategories(cats: Category[]) {
  const next = cats.filter((c) => isCustomCategory(c.id)).slice(0, CUSTOM_MAX);
  write(K.cats, next);
  pushRecords(["categories"], "categories", "PUT", "/api/records/categories", { categories: next });
}
/** 기록 카드 순서 (카테고리 id 배열, 계정별) */
export const loadCategoryOrder = () => read<string[]>(K.catOrder, []).filter((x) => typeof x === "string");
export function saveCategoryOrder(ids: string[]) {
  write(K.catOrder, ids);
  pushRecords(["categories"], "category-order", "PUT", "/api/records/categories", { order: ids });
}

/* ---------- 작은 한 걸음 (기록 탭 › 나 돌보기). 이 기기에만 둔다: 서버로 보내지 않는다. 모양은 lib/steps.ts 가 다듬는다 ---------- */
export const loadStepsRaw = () => read<unknown>(K.steps, null);
export const saveStepsRaw = (value: unknown) => write(K.steps, value);

export const loadNotifSeen = () => read<number>(K.notif, 0);
export const markNotifSeen = () => write(K.notif, Date.now());

/* ---------- 프롬프트 덮어쓰기 (관리자, 기기 공유) ---------- */

/** 관리자 설정: 프롬프트 덮어쓰기 4종 + 사용할 모델(model) */
export type PromptOverrides = Partial<Record<"briefing" | "praise" | "love" | "review" | "model", string>>;
export const loadPrompts = () => readShared<PromptOverrides>(PROMPTS_KEY, {});
export const savePrompts = (p: PromptOverrides) => writeShared(PROMPTS_KEY, p);

/* ---------- 전체 삭제 ---------- */

export function clearAll() {
  const userId = sessionUserId();
  if (userId) clearGuestImport(userId);
  // 현재 계정(또는 게스트)의 개인 데이터만 (커뮤니티는 서버 DB). 로그인 계정이면 서버의 기록도 지운다
  for (const k of Object.values(K)) {
    try {
      window.localStorage.removeItem(ns(k));
    } catch {
      /* noop */
    }
  }
  pushRecords(["journal", "memos", "goals", "schedule", "categories"], "clear", "DELETE", "/api/records");
}

/* ---------- 종류별 삭제 (설정 › 기록 관리) ---------- */

export type RecordKind = "journal" | "memos" | "goals" | "schedule";
/** 한 종류만 지운다. 하루 기록은 그 날 한 행동도 함께. 로그인 계정이면 서버의 같은 종류도 비운다 */
export function clearRecordKind(kind: RecordKind) {
  if (kind === "journal") {
    write(K.log, {});
    saveJournal({});
  } else if (kind === "memos") saveMemos([]);
  else if (kind === "goals") saveGoals([]);
  else saveSchedule([]);
}

/* ---------- 데모용 샘플 ---------- */

export function seedSampleData() {
  const notes: Record<string, string[]> = {
    money: ["계좌 안 봄", "하이닉스 또 빠짐", "전세금 얘기 들음", "지출 줄이기 시작", "앱 하루 한 번만 확인"],
    work: ["일 평소대로", "이력서 한 줄 고침", "공고 3개 저장", "사이드 프로젝트 아이디어", "코드 리뷰 칭찬 받음"],
    relation: ["그 사람이랑 통화", "부모님께 전화", "연락 없음", "만나서 밥 먹음", "솔직하게 얘기함"],
    body: ["잠 4시간", "손 떨림", "산책 20분", "푹 잠", "커피 줄임"],
    mind: ["불안함", "조금 괜찮아짐", "막막함", "할 수 있겠다는 생각", "나를 칭찬해줌"],
  };
  const base: Record<string, number[]> = {
    money:    [-1, -2, -4, -5, -4, -3, -3, -2, -3, -2, -1, -1, 0, 0],
    work:     [0, 0, -1, -1, 0, 0, 1, 1, 0, 1, 1, 2, 2, 2],
    relation: [1, 0, 0, -1, 1, 2, 2, 1, 2, 3, 2, 3, 3, 4],
    body:     [0, -1, -2, -3, -3, -2, -1, -1, 0, 0, 1, 1, 1, 2],
    mind:     [0, -1, -3, -4, -3, -2, -2, -1, -1, 0, 0, 1, 1, 2],
  };
  const didPool = [
    ["산책"],
    ["계좌 안 봄", "일찍 잠"],
    ["운동"],
    ["사람 만남", "밥 챙겨 먹음"],
    ["책 읽음"],
    ["할 일 하나 끝냄", "폰 멀리 둠"],
    ["집 정리"],
  ];
  const j: Journal = {};
  const log: LogBook = {};
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const idx = 13 - i;
    const day: DayRecord = {};
    for (const c of CATEGORIES) {
      const pool = notes[c.id];
      day[c.id] = { score: base[c.id][idx], note: pool[idx % pool.length] };
    }
    const key = todayKey(d);
    j[key] = day;
    log[key] = { did: didPool[idx % didPool.length] };
  }
  write(K.log, log);
  saveJournal(j); // 서버에는 기록과 한 행동이 함께 간다

  const t = Date.now();
  const DAY = 86400000;
  const today = todayKey();
  saveMemos([
    // 오래된 다짐들 (되돌아보기·점검용)
    { id: uid(), cat: "money", text: "주식 수익 100%면 무조건 팔기. 더 오를 것 같아도. 욕심이 수익을 다 먹는다.", pinned: true, createdAt: t - DAY * 365, updatedAt: t - DAY * 365 },
    { id: uid(), cat: "body", text: "커피 3잔 넘기면 손 떨림. 2잔까지만.", pinned: false, createdAt: t - DAY * 200, updatedAt: t - DAY * 200 },
    { id: uid(), cat: "work", text: "이력서는 한 일이 아니라 숫자로 말하기. 매출, 시간, 건수.", pinned: false, createdAt: t - DAY * 150, updatedAt: t - DAY * 150 },
    { id: uid(), cat: "mind", text: "불안할 땐 미래를 재지 말고 오늘 한 걸음만 보기.", pinned: false, createdAt: t - DAY * 90, updatedAt: t - DAY * 90 },
    { id: uid(), cat: "relation", text: "서운하면 돌려 말하지 말고 그날 말하기.", pinned: false, createdAt: t - DAY * 60, updatedAt: t - DAY * 60 },
    // 최근
    { id: uid(), cat: "money", text: "주식은 하루 한 번, 저녁 8시에만 본다. 장중엔 앱 삭제한 셈 치기.", pinned: true, createdAt: t - DAY * 6, updatedAt: t - DAY * 6 },
    { id: uid(), cat: "work", text: "이력서 고치다가 깨달음: 내가 한 일 중 숫자로 말할 수 있는 게 생각보다 많다.", pinned: false, createdAt: t - DAY * 4, updatedAt: t - DAY * 4 },
    { id: uid(), cat: "mind", text: "불안은 미래의 위치를 자꾸 재는 데서 온다. 오늘 한 걸음만 보기.", pinned: true, createdAt: t - DAY * 3, updatedAt: t - DAY * 3 },
    { id: uid(), cat: "body", text: "커피 2잔 이하인 날은 손 떨림이 거의 없었음.", pinned: false, createdAt: t - DAY * 2, updatedAt: t - DAY * 2 },
    { id: uid(), cat: "relation", text: "솔직하게 말했더니 오히려 편해졌다. 다음에도 돌려 말하지 말기.", pinned: false, createdAt: t - DAY, updatedAt: t - DAY },
    { id: uid(), cat: "etc", text: "주말에 한강 자전거. 날씨 좋으면.", pinned: false, createdAt: t - 3600000, updatedAt: t - 3600000 },
    // 오늘 (1년 전 다짐과 맞닿는 상황)
    { id: uid(), cat: "money", text: "오늘 주식 수익 50% 달성. 더 오를 것 같은데 팔까 말까.", pinned: false, createdAt: t - 600000, updatedAt: t - 600000 },
  ]);
  saveGoals([
    {
      id: uid(), title: "이직 준비", cat: "work", why: "지금 자리에서 더 배울 게 없다고 느껴서", createdAt: t - DAY * 10, due: addDays(today, 40),
      steps: [
        { id: uid(), text: "이력서 최신화", done: true },
        { id: uid(), text: "포트폴리오 프로젝트 1개 정리", done: true },
        { id: uid(), text: "공고 10개 리스트업", done: false },
        { id: uid(), text: "지원 3곳", done: false },
      ],
    },
    {
      id: uid(), title: "주식 앱 하루 1번만", cat: "money", why: "자주 볼수록 불안만 커지니까", createdAt: t - DAY * 7,
      steps: [
        { id: uid(), text: "알림 전부 끄기", done: true },
        { id: uid(), text: "홈 화면에서 앱 치우기", done: true },
        { id: uid(), text: "7일 연속 지키기", done: false },
      ],
    },
    {
      id: uid(), title: "일주일에 3번 산책", cat: "body", why: "걷고 나면 머리가 맑아져서", createdAt: t - DAY * 5,
      steps: [
        { id: uid(), text: "월", done: true },
        { id: uid(), text: "수", done: true },
        { id: uid(), text: "금", done: false },
      ],
    },
  ]);
  saveSchedule([
    { id: uid(), date: today, time: "10:00", title: "팀 주간회의", cat: "work", done: false },
    { id: uid(), date: today, time: "19:00", title: "저녁 산책 20분", cat: "body", done: false },
    { id: uid(), date: today, time: "21:00", title: "공고 3개 보기", cat: "work", done: false },
    { id: uid(), date: addDays(today, 1), time: "12:30", title: "친구랑 점심", cat: "relation", done: false },
    { id: uid(), date: addDays(today, 2), title: "전세 계약 서류 확인", cat: "money", done: false },
    { id: uid(), date: addDays(today, 4), time: "15:00", title: "한강 자전거", cat: "etc", done: false },
    { id: uid(), date: addDays(today, -1), time: "20:00", title: "이력서 보내기", cat: "work", done: true },
  ]);
  clearBriefing();
  clearMoments();
}
