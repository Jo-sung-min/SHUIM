import Link from "next/link";
import { useState } from "react";
import type { PetHome, PetView } from "@/lib/pet";
import { Sheet } from "./ui";
import room from "./MoruPet.module.css";
import styles from "./MoruRefuge.module.css";

export const HIDEAWAYS = [
  { id: 9, name: "물안개 굴", place: "바닷가 절벽", art: "coast", detail: "밀물이 길을 덮으면, 저녁 파도 소리만 굴 안으로 들어와요." },
  { id: 10, name: "구름잠 굴", place: "산꼭대기 바위틈", art: "summit", detail: "구름이 발아래로 흐르고, 솔바람이 바위 지붕을 스쳐 가요." },
];
const foods = [
  { id: "riceball", name: "김 주먹밥" }, { id: "sweetpotato", name: "갓 구운 군고구마" },
  { id: "soup", name: "단호박 수프" }, { id: "biscuit", name: "별 버터쿠키" },
];
const art = (name: string) => `/pet-refuge/${name}.webp`;
export type RefugeTab = "market" | "hideaway";
export function RefugeScene({ id }: { id: number }) {
  const site = HIDEAWAYS.find(h => h.id === id);
  return site ? <img className={styles.scene} src={art(site.art)} alt={site.place + "에 지은 나의 " + site.name} /> : null;
}
interface Props {
  tab: RefugeTab; pet: PetView | null; busy: boolean; error: string; name: string;
  onClose: () => void;
  onFood: (item: string, eat: boolean) => Promise<boolean>;
  onBuild: (home: PetHome) => void;
  onFurniture: () => void;
}
export function RefugeSheet({ tab, pet, busy, error, name, onClose, onFood, onBuild, onFurniture }: Props) {
  const [bag, setBag] = useState(false);
  const [notice, setNotice] = useState("");
  const [siteId, setSiteId] = useState(() => HIDEAWAYS.find(h => h.id === pet?.homeId)?.id
    ?? HIDEAWAYS.find(h => pet?.ownedHomes.includes(h.id))?.id ?? 9);
  const site = HIDEAWAYS.find(h => h.id === siteId)!;
  const offer = pet?.homes.find(h => h.id === site.id);
  const owned = Boolean(pet?.ownedHomes.includes(site.id));
  const current = pet?.homeId === site.id;
  const quantity = (id: string) => pet?.pantry?.[id] ?? 0;
  const stock = Object.values(pet?.pantry ?? {}).reduce((sum, count) => sum + count, 0);
  const menu = pet?.menu ?? foods;
  const visible = bag ? menu.filter(f => quantity(f.id) > 0) : menu;
  const afford = !offer || owned || (pet?.points ?? 0) >= offer.cost;
  return <Sheet open backClose={false} title={tab === "market" ? "모루의 작은 상점" : "나만의 아지트"} onClose={onClose} className={room.handSheet}>
    <div className={styles.body}>
      {pet && <p className={styles.balance}>방문포인트 <b>{pet.points.toLocaleString()} P</b></p>}
      {tab === "market" ? <>
        {pet && <div className={styles.tabs} role="group" aria-label="진열대와 가방">
          <button type="button" disabled={busy} aria-pressed={!bag} onClick={() => { setBag(false); setNotice(""); }}>진열대</button>
          <button type="button" disabled={busy} aria-pressed={bag} onClick={() => { setBag(true); setNotice(""); }}>내 가방 · {stock}</button>
        </div>}
        <div className={styles.goods}>
          {visible.map(f => {
            const food = pet?.menu?.find(entry => entry.id === f.id);
            const enough = !food || (pet?.points ?? 0) >= food.price;
            return <article key={f.id}>
              <img alt="" src={art(f.id)} width="78" height="78" />
              <div><strong>{f.name}</strong>{food && <small>{bag ? `가방에 ${quantity(f.id)}개` : `${food.price} P`} · 성장 +{food.xp}</small>}</div>
              {food && <button type="button" disabled={busy || (!bag && !enough)} aria-label={f.name + (bag ? " 먹이기" : " 사기")} onClick={async () => {
                setNotice("");
                if (await onFood(f.id, bag) && !bag) setNotice(`${f.name} 한 개를 가방에 담았어요.`);
              }} title={bag ? name + "에게 먹이기" : undefined}>{bag ? "먹이기" : enough ? "사기" : "포인트 부족"}</button>}
            </article>;
          })}
        </div>
        {bag && visible.length === 0 && <p className={styles.note}>가방이 비어 있어요. 진열대에서 첫 간식을 골라 주세요.</p>}
        {pet && !bag && <button type="button" className={styles.textButton} disabled={busy} onClick={onFurniture}>방에 놓을 가구 보기 ›</button>}
        {!pet && <Link className={styles.action} href="/auth">로그인하고 장보기</Link>}
      </> : <>
        <div className={styles.tabs} aria-label="아지트 터" role="group">{HIDEAWAYS.map(h => <button key={h.id} type="button"
          disabled={busy} aria-pressed={siteId === h.id} onClick={() => setSiteId(h.id)}>{h.place}</button>)}</div>
        <div className={styles.landscape}><img src={art(site.art)} alt={site.place + " 안쪽에서 바라본 풍경"} />
          <div><small>{site.place}</small><strong>{site.name}</strong></div></div>
        <p className={styles.detail}>{site.detail}</p>
        {!owned && <p className={styles.note}>{offer?.cost ? "이곳에도 러그와 종이 등이 놓여요. 먼저 지은 아지트는 언제든 다시 찾을 수 있어요." : "첫 아지트는 무료예요. 러그를 깔고 종이 등에 불을 밝히는 것부터 시작해요."}</p>}
        {pet && offer ? <button className={styles.action} type="button" disabled={busy || !afford} onClick={() => onBuild(offer)}>
          {current ? "이 아지트 꾸미기" : owned ? "아지트로 돌아가기" : !afford ? `${offer.cost - pet.points} P 더 모으면 지을 수 있어요` : `여기에 짓기 · ${offer.cost === 0 ? "무료" : offer.cost + " P"}`}
        </button> : <Link className={styles.action} href="/auth">로그인하고 아지트 짓기</Link>}
      </>}
      {notice && !error && <p className={styles.feedback} role="status">{notice}</p>}
      {error && <p className={room.error} role="alert">{error}</p>}
    </div>
  </Sheet>;
}
