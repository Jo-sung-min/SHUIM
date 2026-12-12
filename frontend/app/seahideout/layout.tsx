import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "바다아지트",
  description: "절벽 잔교 끝, 모닥불이 타오르는 아지트에서 이불을 두르고 창 너머 바다를 바라봐요.",
  alternates: { canonical: "/seahideout" },
  robots: { index: false, follow: false },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
