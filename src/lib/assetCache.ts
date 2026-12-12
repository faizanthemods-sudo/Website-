import {
  AI_BACKGROUNDS,
  AI_ICONS,
  AI_THUMBNAILS,
  DASH_PNG_ICONS,
  MORE_PNG_ICONS,
  NAV_PNG_ICONS,
  OFFICIAL_LOGO_PATH,
  PROOFS_PNG_ICONS,
  TEAM_PNG_ICONS,
} from './assets';

const CACHE_NAME = 'malika-royal-assets-v6';
const CACHE_FLAG_KEY = 'malika_asset_cache_warmed_v6';

const resolvedObjectUrls = new Map<string, string>();
let warmStarted = false;

export function getAllPlatformAssetUrls(): string[] {
  return [
    OFFICIAL_LOGO_PATH,
    ...Object.values(AI_ICONS),
    ...Object.values(NAV_PNG_ICONS),
    ...Object.values(DASH_PNG_ICONS),
    ...Object.values(TEAM_PNG_ICONS),
    ...Object.values(PROOFS_PNG_ICONS),
    ...Object.values(MORE_PNG_ICONS),
    ...Object.values(AI_BACKGROUNDS),
    ...Object.values(AI_THUMBNAILS),
  ];
}

export function getCachedAssetSrc(url: string): string {
  return resolvedObjectUrls.get(url) || url;
}

/**
 * Preloads and caches static images/icons in browser Cache Storage and JS memory
 * so navigating across tabs never re-fetches static visual assets from the server.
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
    const cache = 'caches' in window ? await window.caches.open(CACHE_NAME) : null;

    await Promise.all(
      urls.map(async (url) => {
        try {
          if (cache) {
            let response = await cache.match(url);
            if (!response) {
              const fetched = await fetch(url, { cache: 'force-cache' });
              if (fetched.ok) {
                await cache.put(url, fetched.clone());
                response = fetched;
              }
            }
            if (response) {
              const blob = await response.blob();
              const objUrl = URL.createObjectURL(blob);
              resolvedObjectUrls.set(url, objUrl);
              cachedCount += 1;
              return;
            }
          }

          // Fallback to browser Image memory decode cache
          await new Promise<void>((resolve) => {
            const img = new Image();
            img.onload = () => {
              cachedCount += 1;
              resolve();
            };
            img.onerror = () => resolve();
            img.src = url;
          });
        } catch {
          // Ignore single asset failure; <img> fallback handles gracefully
        }
      })
    );

    localStorage.setItem(CACHE_FLAG_KEY, new Date().toISOString());
  } catch {
    // Ignore Cache Storage restrictions
  }

  return cachedCount;
}

export function getAssetCacheTimestamp(): string | null {
  try {
    return localStorage.getItem(CACHE_FLAG_KEY);
  } catch {
    return null;
  }
}

export async function clearAndRebuildAssetCache(): Promise<number> {
  warmStarted = false;
  for (const objUrl of resolvedObjectUrls.values()) {
    URL.revokeObjectURL(objUrl);
  }
  resolvedObjectUrls.clear();
  try {
    localStorage.removeItem(CACHE_FLAG_KEY);
    if ('caches' in window) {
      await window.caches.delete(CACHE_NAME);
    }
  } catch {
    // Ignore
  }
  return warmAndCacheStaticAssets();
}
