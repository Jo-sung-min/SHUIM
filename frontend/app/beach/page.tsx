"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Suspense, useState, type MouseEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { IconChevronR, IconUsers } from "@/components/Icons";
import styles from "@/components/beach/beach.module.css";
import { assetCssUrl } from "@/lib/assets";
import { mapHref, PUBLIC_SPACE_ID } from "@/lib/beach/maps";
import { rememberBeachReturn } from "@/lib/beach/return";
import { requestCommunityConsent, requireCommunityConsent } from "@/lib/consent";

/**
 * 소로우 바닷가: 1인칭으로 모여 있는 공간. 3D 엔진(three.js)은 이 화면을 열 때만 내려받고 서버에서는 그리지 않는다
 * (앱인토스 미니앱 정적 번들에서도 그대로 돈다)
 */
const BeachScene = dynamic(() => import("@/components/beach/BeachScene"), {
  ssr: false,
  loading: () => (
    <div className={styles.root}>
      <div className={styles.center} role="status" aria-live="polite">
        <p className={styles.loadingDots}>바닷가로 가는 중</p>
        <small>하얀 모래와 파도 소리 곁으로</small>
      </div>
    </div>
  ),
});

export default function BeachPage() {
  return <Suspense><ScopedBeach /></Suspense>;
}

function ScopedBeach() {
  const search = useSearchParams();
  const communityId = search.get("communityId") ?? "";
  if (!communityId.trim()) return <BeachEntrance />;
  return <BeachScene key={communityId} communityId={communityId} />;
}

// 주소만 열었을 때는 다른 사람에게 모습이 보이기 전에 공간을 직접 고른다.
function BeachEntrance() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function enterPublic(event: MouseEvent<HTMLButtonElement>) {
    const button = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      if (!await requestCommunityConsent() || !button.isConnected) return;
      await requireCommunityConsent();
      if (!button.isConnected) return;
      rememberBeachReturn();
      router.replace(mapHref("beach", PUBLIC_SPACE_ID));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.entrance} style={{ backgroundImage: assetCssUrl("/beach/places/beach-v1.webp") }}>
      <div>
        <h1>바닷가</h1>
        <p>공용 바닷가에서는 누구나 함께 쉴 수 있어요.</p>
        <button type="button" onClick={enterPublic} disabled={busy}>
          <IconUsers />{busy ? "입장 준비 중…" : "공용 바닷가 들어가기"}
        </button>
        <Link href="/c/home" replace>내 소로우에서 고르기<IconChevronR /></Link>
        {error && <p role="alert">{error}</p>}
      </div>
    </main>
  );
}
