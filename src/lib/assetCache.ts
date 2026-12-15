import {
  AI_BACKGROUNDS,
  AI_ICONS,
  AI_THUMBNAILS,
  DASH_PNG_ICONS,
  DEFAULT_POSTER_IMAGE_PATH,
  FAVICON_IMAGE_PATH,
  FAVICON_SVG_PATH,
  FREE_REWARD_ICON_PATH,
  MORE_PNG_ICONS,
  NAV_PNG_ICONS,
  OFFICIAL_LOGO_PATH,
  PROOFS_PNG_ICONS,
  SPIN_ASSETS,
  TEAM_PNG_ICONS,
} from './assets';

const STATIC_CACHE_NAME = 'malika-static-assets-v7';
const DYNAMIC_CACHE_NAME = 'malika-dynamic-media-v7';
const STATIC_ASSETS_MANIFEST_KEY = 'malika_cache_static_icons_v1';
const LEGACY_CACHE_FLAG_KEY = 'malika_asset_cache_warmed_v6';
const STATIC_ASSET_VERSION = 'v7';

const resolvedObjectUrls = new Map<string, string>();
let warmStarted = false;
let activePosterCachedUrl = '';

export function getAllPlatformAssetUrls(): string[] {
  const unique = new Set<string>([
    OFFICIAL_LOGO_PATH,
    FAVICON_SVG_PATH,
    FAVICON_IMAGE_PATH,
    DEFAULT_POSTER_IMAGE_PATH,
    FREE_REWARD_ICON_PATH,
    ...Object.values(AI_ICONS),
    ...Object.values(NAV_PNG_ICONS),
    ...Object.values(DASH_PNG_ICONS),
    ...Object.values(TEAM_PNG_ICONS),
    ...Object.values(PROOFS_PNG_ICONS),
    ...Object.values(MORE_PNG_ICONS),
    ...Object.values(AI_BACKGROUNDS),
    ...Object.values(AI_THUMBNAILS),
    ...Object.values(SPIN_ASSETS),
  ]);
  return Array.from(unique);
}

const STATIC_ASSET_SET = new Set<string>(getAllPlatformAssetUrls());

export function getCachedAssetSrc(url: string): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  return resolvedObjectUrls.get(clean) || clean;
}

function emitCacheEvent(name: string, detail?: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(name, { detail }));
  } catch {
    // Ignore CustomEvent issues
  }
}

async function cacheSingleAsset(
  cache: Cache | null,
  url: string,
  allowNetworkFetch = true
): Promise<boolean> {
  const clean = (url || '').trim();
  if (!clean) return false;
  if (clean.startsWith('data:') || clean.startsWith('blob:')) {
    return true;
  }
  if (resolvedObjectUrls.has(clean)) {
    return true;
  }

  try {
    if (cache) {
      let response = await cache.match(clean);
      if (!response && allowNetworkFetch) {
        const isSameOrigin = clean.startsWith('/');
        const fetched = await fetch(clean, {
          cache: 'force-cache',
          mode: isSameOrigin ? 'same-origin' : 'cors',
        });
        if (fetched.ok) {
          await cache.put(clean, fetched.clone());
          response = fetched;
        }
      }
      if (response) {
        const blob = await response.blob();
        const objUrl = URL.createObjectURL(blob);
        resolvedObjectUrls.set(clean, objUrl);
        return true;
      }
    }

    // Fallback: warm browser memory decode cache cleanly
    await new Promise<void>((resolve) => {
      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.onload = () => resolve();
      img.onerror = () => resolve();
      img.src = clean;
    });
    return true;
  } catch {
    // CORS/offline fallback: still let <img> render URL directly
    return false;
  }
}

function persistStaticAssetManifest(): void {
  try {
    localStorage.removeItem(LEGACY_CACHE_FLAG_KEY);
    const manifest = {
      version: STATIC_ASSET_VERSION,
      updatedAt: new Date().toISOString(),
      favicon: [FAVICON_SVG_PATH, FAVICON_IMAGE_PATH],
      freeRewardIcon: FREE_REWARD_ICON_PATH,
      planImages: [
        DASH_PNG_ICONS.recharge,
        NAV_PNG_ICONS.plans,
        DASH_PNG_ICONS.reactor,
        AI_THUMBNAILS.plans,
      ],
      icons: [
        ...Object.values(AI_ICONS),
        ...Object.values(NAV_PNG_ICONS),
        ...Object.values(DASH_PNG_ICONS),
        ...Object.values(TEAM_PNG_ICONS),
        ...Object.values(PROOFS_PNG_ICONS),
        ...Object.values(MORE_PNG_ICONS),
      ],
      staticImages: [
        OFFICIAL_LOGO_PATH,
        DEFAULT_POSTER_IMAGE_PATH,
        ...Object.values(AI_BACKGROUNDS),
        ...Object.values(AI_THUMBNAILS),
        ...Object.values(SPIN_ASSETS),
      ],
    };
    localStorage.setItem(STATIC_ASSETS_MANIFEST_KEY, JSON.stringify(manifest));
  } catch {
    // Ignore storage quota warning
  }
}

/**
 * Preloads and caches static icons, plan images, free reward icon, favicon, and static visuals
 * once. Unchanged items are served from browser Cache Storage without re-fetching.
 */
export async function warmAndCacheStaticAssets(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  if (warmStarted && resolvedObjectUrls.size > 0) {
    return resolvedObjectUrls.size;
  }
  warmStarted = true;

  const urls = getAllPlatformAssetUrls();
  let cachedCount = 0;

  try {
    const cache = 'caches' in window ? await window.caches.open(STATIC_CACHE_NAME) : null;

    await Promise.all(
      urls.map(async (url) => {
        const ok = await cacheSingleAsset(cache, url, true);
        if (ok) cachedCount += 1;
      })
    );

    persistStaticAssetManifest();
    emitCacheEvent('malika:asset-resolved');
  } catch {
    // Ignore Cache Storage restrictions
  }

  return cachedCount;
}

/**
 * Smart Poster Cache Update:
 * When Admin updates the Plan List Poster, ONLY the poster cache is evicted and refreshed.
 * Static icons, plan images, logos, and the rest of the website remain untouched.
 */
export async function syncPosterAssetCache(
  nextPosterUrl: string,
  prevPosterUrl?: string
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const cleanNext = (nextPosterUrl || DEFAULT_POSTER_IMAGE_PATH).trim();
  const cleanPrev = (prevPosterUrl || activePosterCachedUrl).trim();

  if (cleanNext === activePosterCachedUrl && (cleanNext.startsWith('data:') || resolvedObjectUrls.has(cleanNext))) {
    return false;
  }

  try {
    const cache = 'caches' in window ? await window.caches.open(DYNAMIC_CACHE_NAME) : null;

    // Evict ONLY the previous dynamic poster if it changed and isn't one of our static assets
    if (cleanPrev && cleanPrev !== cleanNext && !STATIC_ASSET_SET.has(cleanPrev)) {
      const oldObj = resolvedObjectUrls.get(cleanPrev);
      if (oldObj) {
        URL.revokeObjectURL(oldObj);
        resolvedObjectUrls.delete(cleanPrev);
      }
      if (cache) {
        await cache.delete(cleanPrev);
      }
    }

    if (!cleanNext.startsWith('data:') && !cleanNext.startsWith('blob:')) {
      const targetCache = STATIC_ASSET_SET.has(cleanNext) && 'caches' in window
        ? await window.caches.open(STATIC_CACHE_NAME)
        : cache;
      await cacheSingleAsset(targetCache, cleanNext, true);
    }

    activePosterCachedUrl = cleanNext;
    emitCacheEvent('malika:poster-cache-updated', { url: cleanNext });
    emitCacheEvent('malika:asset-resolved', { url: cleanNext });
    return true;
  } catch {
    activePosterCachedUrl = cleanNext;
    return false;
  }
}

/**
 * Smart Dynamic Media Cache Sync:
 * Caches ONLY new or changed Payment Method Logos and Proof Thumbnails.
 * Previously cached URLs stay untouched.
 */
export async function syncDynamicImageCaches(urls: string[]): Promise<void> {
  if (typeof window === 'undefined') return;
  const cleanUrls = Array.from(
    new Set(
      urls
        .map((u) => (u || '').trim())
        .filter((u) => Boolean(u) && !u.startsWith('data:') && !u.startsWith('blob:'))
    )
  );

  const missing = cleanUrls.filter((url) => !resolvedObjectUrls.has(url));
  if (missing.length === 0) return;

  try {
    const cache = 'caches' in window ? await window.caches.open(DYNAMIC_CACHE_NAME) : null;
    await Promise.all(missing.map((url) => cacheSingleAsset(cache, url, true)));
    emitCacheEvent('malika:asset-resolved');
  } catch {
    // Ignore dynamic cache error
  }
}

export function getAssetCacheTimestamp(): string | null {
  try {
    const raw = localStorage.getItem(STATIC_ASSETS_MANIFEST_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { updatedAt?: string };
    return parsed.updatedAt || null;
  } catch {
    return null;
  }
}

export async function clearAndRebuildAssetCache(): Promise<number> {
  warmStarted = false;
  activePosterCachedUrl = '';
  for (const objUrl of resolvedObjectUrls.values()) {
    URL.revokeObjectURL(objUrl);
  }
  resolvedObjectUrls.clear();
  try {
    localStorage.removeItem(STATIC_ASSETS_MANIFEST_KEY);
    localStorage.removeItem(LEGACY_CACHE_FLAG_KEY);
    if ('caches' in window) {
      await window.caches.delete(STATIC_CACHE_NAME);
      await window.caches.delete(DYNAMIC_CACHE_NAME);
    }
  } catch {
    // Ignore
  }
  return warmAndCacheStaticAssets();
}
