"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import styles from "./StarlightGarden.module.css";

export function Lantern() {
  return <svg aria-hidden="true" width="23" height="26" viewBox="0 0 32 36" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round">
    <path d="M10 5h12M10 25h12M16 25v7m-2 1 2-4 2 4M10 5Q1 14 10 25h12Q31 14 22 5Z" />
    <path d="M14 5Q9 14 14 25M18 5q5 9 0 20M2 5h4M4 3v4m22 19h4m-2-2v4" />
  </svg>;
}

function Overlay({ onCancel, children }: { onCancel: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={styles.dialog} aria-labelledby="starlight-title"
    onCancel={event => { event.preventDefault(); onCancel(); }}>
    {children}
  </dialog>;
}

export function WriteWish({ onCancel, onSend }: { onCancel: () => void; onSend: (text: string) => void }) {
  const [text, setText] = useState("");
  return <Overlay onCancel={onCancel}>
    <form onSubmit={e => { e.preventDefault(); if (text.trim()) onSend(text.trim()); }} autoComplete="off">
      <div className={styles.emblem}><Lantern /></div>
      <h2 id="starlight-title"><label htmlFor="starlight-ink">풍등에 소원을 적어보세요</label></h2>
      <div className={styles.paper}>
        <textarea id="starlight-ink" rows={3} required maxLength={60} value={text} spellCheck={false}
          placeholder="내가 바라는 건…" onChange={e => setText(e.currentTarget.value)} />
        <span>{text.length} / 60</span>
      </div>
      <p className={styles.privacy}>소원은 나에게만 보이고 저장되지 않아요.</p>
      <div className={styles.buttons}>
        <button type="button" onClick={onCancel}>취소</button>
        <button type="submit" disabled={!text.trim()} className={styles.gold}><Lantern />등 날리기</button>
      </div>
    </form>
  </Overlay>;
}
