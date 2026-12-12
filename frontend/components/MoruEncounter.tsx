import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { haptic } from "@/lib/haptics";
import { ENCOUNTER_SCRIPT } from "@/lib/moru-encounter-script";
import { ENCOUNTER_STAGES, type EncounterStage } from "@/lib/pet";
import type { StoryPage } from "@/lib/moru-encounter";
import MoruEncounterScene from "./MoruEncounterScene";
import styles from "./MoruEncounter.module.css";

export interface MoruEncounterProps {
  stage: StoryPage;
  onAdvance: (next: EncounterStage) => void | Promise<void>;
  busy: boolean;
  error: string;
  menu?: ReactNode;
  finishLabel?: string;
  playing?: boolean;
  onOpen?: () => void;
  reader?: string;
}

function readBookmark(key: string | null, stage: StoryPage): string {
  if (key) {
    try {
      const saved = JSON.parse(window.localStorage.getItem(key) ?? "null");
      if (saved?.stage === stage && Object.hasOwn(ENCOUNTER_SCRIPT[stage], saved.node)) return saved.node;
    } catch { /* Reading is still available without browser storage. */ }
  }
  return "start";
}

export default function MoruEncounter(props: MoruEncounterProps) {
  return <EncounterPage key={props.stage} {...props} />;
}

function EncounterPage({ stage, onAdvance, busy, error, menu, finishLabel, playing = stage !== "window", onOpen, reader }: MoruEncounterProps) {
  const bookmark = reader && playing ? `sorow.moru.novel.v1.${reader}` : null;
  const [node, setNode] = useState(() => readBookmark(bookmark, stage));
  const beat = ENCOUNTER_SCRIPT[stage][node];
  const lineId = useId();
  const acting = useRef(false);
  const controls = useRef<HTMLDivElement>(null);
  const ending = beat.next === "complete";
  const label = !playing ? (stage === "window" ? "창문을 연다" : "이어서 읽기") : ending ? (finishLabel ?? "모루와 살아간다") : undefined;

  useEffect(() => {
    if (!playing || !controls.current) return;
    const dialog = controls.current.closest("dialog");
    if (dialog?.open && (!dialog.contains(document.activeElement) || document.activeElement === dialog)) {
      controls.current.querySelector("button")?.focus({ preventScroll: true });
    }
  }, [node, playing]);

  async function act(event: MouseEvent<HTMLButtonElement>, target?: string) {
    if (busy || acting.current || (beat.choices && event.detail > 1)) return;
    if (!playing) {
      onOpen?.();
      if (stage !== "window") return;
    }
    if (!target) return;
    const pages = ENCOUNTER_SCRIPT[stage];
    if (Object.hasOwn(pages, target)) {
      if (pages[target].touch) haptic([12, 90, 12]);
      setNode(target);
      if (bookmark) {
        try { window.localStorage.setItem(bookmark, JSON.stringify({ stage, node: target })); } catch { /* Continue this visit. */ }
      }
      return;
    }
    const checkpoint = ENCOUNTER_STAGES.find(s => s === target);
    if (!checkpoint) return;
    acting.current = true;
    try { await onAdvance(checkpoint); } finally { acting.current = false; }
  }

  const choices = playing ? beat.choices : undefined;
  return <section className={styles.panel} data-mode={playing ? "playing" : "cover"} data-stage={stage} aria-label="모루와의 첫 만남">
    <div className={styles.art} data-responded={playing && beat.touch || undefined} aria-hidden="true"><MoruEncounterScene stage={stage} /></div>
    {menu && <div className={styles.menu}>{menu}</div>}
    <div className={styles.controls} ref={controls}>
      <div className={styles.dialogue} aria-live="polite" aria-atomic="true" id={lineId}>
        {playing && beat.speaker && <span className={styles.speaker}>{beat.speaker}</span>}
        <p className={styles.line} key={node}>{playing ? beat.text : stage === "window" ? "…톡." : "모루와의 첫 만남"}</p>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {choices ? <div className={styles.choices} role="group" aria-labelledby={lineId}>
        {choices.map(choice => <button type="button" key={choice.to} className={styles.choice} data-novel-action=""
          disabled={busy} onClick={e => void act(e, choice.to)}>{choice.label}</button>)}
      </div> : <button className={styles.advance} type="button" data-novel-action="" aria-label={label ?? "다음 대사"}
        disabled={busy} aria-busy={busy || undefined} onClick={e => void act(e, beat.next)}>
        {label && <span className={styles.nextLabel}>{label}</span>}
        <span className={styles.nextGlyph} aria-hidden="true">▸</span>
      </button>}
    </div>
  </section>;
}
