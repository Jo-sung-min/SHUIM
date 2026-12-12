/** Published media keeps its CDN path. API and user uploads never pass through this mapping. */
function assetBase(value: string): string {
  if (!value.trim()) return "";
  try {
    const url = new URL(value.trim());
    if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.search || url.hash) return "";
    return url.href.replace(/\/+$/, "");
  } catch { return ""; }
}

export const DEFAULT_ASSET_BASE_URL = "https://cdn.sorow.co.kr";
// Public image/model files live only on the CDN. An unset or malformed override
// must keep the verified production origin instead of requesting deleted local files.
// Next.js replaces this direct reference at build time in both server and client bundles.
const BASE = assetBase(process.env.NEXT_PUBLIC_ASSET_BASE_URL ?? "") || DEFAULT_ASSET_BASE_URL;
/** For <link rel="preconnect">: the CDN connection opens while HTML/JS load, before the first image request. */
export const ASSET_ORIGIN = new URL(BASE).origin;
const ROOT_MEDIA = new Set([
  "/splash.webp", "/sorow-logo.png", "/favicon.svg",
  "/icon-192.png", "/icon-512.png", "/icon-512-maskable.png", "/apple-icon.png",
]);

export function assetUrl(path: string): string {
  if (!path.startsWith("/") || path.startsWith("//")) return path;
  try {
    const url = new URL(path, "https://public-assets.invalid");
    if (url.origin !== "https://public-assets.invalid") return path;
    if (/^\/brand\/(?:half-mask-(?:48|180|192|512)-v1\.png|share-v1\.jpg)$/.test(url.pathname)) {
      return process.env.NEXT_PUBLIC_SOROW_BRAND_PUBLISHED === "1" ? `${BASE}${url.pathname}${url.search}${url.hash}` : path;
    }
    const publicMedia = ROOT_MEDIA.has(url.pathname)
      || /^\/cloudspa\/models\/[\w-]+\.glb$/.test(url.pathname)
      || /^\/garden\/models\/noel-[\w-]+-mobile-v\d+\.glb$/.test(url.pathname)
      || (/^\/(?:(?:beach|feed|moru)\/|(?:garden|cloudspa|baikal)\/art\/)/.test(url.pathname) && /\.(?:avif|webp|png|jpe?g|gif|svg|glb|gltf|ktx2|basis|bin|mp3)$/i.test(url.pathname));
    return publicMedia ? `${BASE}${url.pathname}${url.search}${url.hash}` : path;
  } catch { return path; }
}

/** Quoted CSS URLs also work for filenames with spaces or punctuation. */
export const assetCssUrl = (path: string) => `url(${JSON.stringify(assetUrl(path))})`;

/** Anonymous CORS keeps cross-origin textures origin-clean for WebGL, atlas pixel reads and photo capture. */
export function assetLoader<T extends { crossOrigin?: string; withCredentials?: boolean }>(loader: T): T {
  loader.crossOrigin = "anonymous";
  loader.withCredentials = false;
  return loader;
}

export const publicAssetStyles = {
  "--sorow-logo-image": assetCssUrl("/sorow-logo.png"),
  "--sorow-brand-image": assetCssUrl("/brand/half-mask-192-v1.png"),
  "--beach-character-atlas": assetCssUrl("/beach/chars-v2.png"),
  "--beach-landscape-image": assetCssUrl("/beach/real/paradise-panorama-v1.webp"),
};
