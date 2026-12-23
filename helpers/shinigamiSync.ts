import { getDb, saveDb, slugify } from "../data/store";
import type {
  ChapterRecord,
  DeRadianceDatabase,
  WorkRecord,
  WorkStatus,
} from "../types/deradiance";

const SHINIGAMI_BASE = (
  process.env.SHINIGAMI_API_URL || "https://api.shinigami.io/v1"
).replace(/\/+$/, "");

const CACHE_TTL_MS = 10 * 60 * 1000;
const ERROR_RETRY_MS = 15 * 1000;
let lastCatalogSync = 0;
let lastCatalogError = 0;
let catalogSyncPromise: Promise<void> | null = null;

async function fetchJson<T>(
  url: string,
  timeoutMs = process.env.VERCEL ? 8000 : 15000
): Promise<T> {
  const res = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": "DeRadiance.Scans/1.0",
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return (await res.json()) as T;
}

interface ShinigamiTaxonomyItem {
  name: string;
  slug: string;
}

interface ShinigamiMangaItem {
  manga_id: string;
  title: string;
  description?: string;
  release_year?: string;
  status?: number;
  cover_image_url?: string;
  cover_portrait_url?: string;
  view_count?: number;
  user_rate?: number;
  is_recommended?: boolean;
  latest_chapter_id?: string;
  latest_chapter_number?: number;
  latest_chapter_time?: string;
  updated_at?: string;
  created_at?: string;
  taxonomy?: {
    Author?: ShinigamiTaxonomyItem[];
    Artist?: ShinigamiTaxonomyItem[];
    Format?: ShinigamiTaxonomyItem[];
    Genre?: ShinigamiTaxonomyItem[];
  };
}

interface ShinigamiChapterItem {
  chapter_id: string;
  manga_id: string;
  chapter_title?: string;
  chapter_number: number;
  view_count?: number;
  release_date?: string;
}

interface ShinigamiChapterDetail {
  chapter_id: string;
  base_url: string;
  chapter: {
    path: string;
    data: string[];
  };
}

function ensureGenre(db: DeRadianceDatabase, name: string, slugVal?: string): number | null {
  const clean = name.trim();
  const slug = (slugVal || slugify(clean)).trim();
  if (!clean || !slug) return null;

  const existing = db.genres.find(
    (g) => g.slug === slug || g.name.toLowerCase() === clean.toLowerCase()
  );
  if (existing) return existing.id;

  db.counters.genre += 1;
  db.genres.push({
    id: db.counters.genre,
    name: clean,
    slug,
    section: "hiburan",
  });
  return db.counters.genre;
}

function mapStatus(status?: number): WorkStatus {
  if (status === 2) return "completed";
  if (status === 3) return "hiatus";
  return "ongoing";
}

function upsertShinigamiManga(
  item: ShinigamiMangaItem,
  db: DeRadianceDatabase,
  markFeaturedIfRecommended = true
): WorkRecord | null {
  if (!item.manga_id || !item.title) return null;

  const baseSlug = slugify(item.title) || item.manga_id;
  let work = db.works.find(
    (w) => w.external_id === item.manga_id || w.slug === baseSlug
  );

  const genreIds: number[] = [];
  for (const g of item.taxonomy?.Genre ?? []) {
    const id = ensureGenre(db, g.name, g.slug);
    if (id && !genreIds.includes(id)) genreIds.push(id);
  }

  const author =
    (item.taxonomy?.Author ?? []).map((a) => a.name).join(", ") ||
    (item.taxonomy?.Format ?? []).map((f) => f.name).join(", ") ||
    "Shinigami";
  const artist =
    (item.taxonomy?.Artist ?? []).map((a) => a.name).join(", ") || null;

  const coverUrl =
    item.cover_portrait_url ||
    item.cover_image_url ||
    "/covers/pendekar-langit.svg";
  const bannerUrl = item.cover_image_url || coverUrl;
  const updatedAt =
    item.latest_chapter_time || item.updated_at || new Date().toISOString();
  const createdAt = item.created_at || updatedAt;

  if (!work) {
    let finalSlug = baseSlug;
    let suffix = 1;
    while (db.works.some((w) => w.slug === finalSlug)) {
      suffix += 1;
      finalSlug = `${baseSlug}-${suffix}`;
    }

    db.counters.work += 1;
    work = {
      id: db.counters.work,
      title: item.title,
      slug: finalSlug,
      type: "comic",
      section: "hiburan",
      author,
      artist,
      owner_user_id: null,
      synopsis: item.description || `${item.title}`,
      cover_url: coverUrl,
      banner_url: bannerUrl,
      status: mapStatus(item.status),
      rating: Number(item.user_rate) || 4.8,
      views_count: Number(item.view_count) || 0,
      is_featured: markFeaturedIfRecommended ? Boolean(item.is_recommended) : false,
      release_year: item.release_year ? Number(item.release_year) || null : null,
      language: "Indonesia",
      genre_ids: genreIds,
      source: "shinigami",
      external_id: item.manga_id,
      synced_detail: false,
      created_at: createdAt,
      updated_at: updatedAt,
    };
    db.works.push(work);
  } else {
    work.title = item.title;
    work.author = author;
    work.artist = artist;
    if (item.description) work.synopsis = item.description;
    work.cover_url = coverUrl;
    work.banner_url = bannerUrl;
    work.status = mapStatus(item.status);
    if (item.user_rate) work.rating = Number(item.user_rate);
    if (typeof item.view_count === "number") work.views_count = item.view_count;
    if (markFeaturedIfRecommended && item.is_recommended) {
      work.is_featured = true;
    }
    if (genreIds.length > 0) work.genre_ids = genreIds;
    work.source = "shinigami";
    work.external_id = item.manga_id;
    work.updated_at = updatedAt;
  }

  if (item.latest_chapter_number && item.latest_chapter_id) {
    const chNum = Number(item.latest_chapter_number);
    const existingCh = db.chapters.find(
      (c) => c.work_id === work!.id && c.chapter_number === chNum
    );
    if (!existingCh) {
      db.counters.chapter += 1;
      db.chapters.push({
        id: db.counters.chapter,
        work_id: work.id,
        chapter_number: chNum,
        title: `Chapter ${chNum}`,
        published_at: updatedAt,
        views_count: 0,
        pages: null,
        content: null,
        pdf_url: null,
        external_id: item.latest_chapter_id,
      });
    } else if (!existingCh.external_id) {
      existingCh.external_id = item.latest_chapter_id;
    }
  }

  return work;
}

export async function syncShinigamiCatalog(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCatalogSync < CACHE_TTL_MS) {
    return;
  }
  if (!force && now - lastCatalogError < ERROR_RETRY_MS) {
    return;
  }
  // On Vercel serverless cold starts, serve the bundled db.json catalog immediately
  // instead of blocking the response for full multi-page Shinigami sync.
  if (
    !force &&
    process.env.VERCEL &&
    lastCatalogSync === 0 &&
    getDb().works.some((w) => w.source === "shinigami")
  ) {
    lastCatalogSync = now;
    return;
  }
  if (catalogSyncPromise) {
    return catalogSyncPromise;
  }

  catalogSyncPromise = (async () => {
    try {
      const items: ShinigamiMangaItem[] = [];
      let offset = 0;
      const batchSize = 100;

      while (true) {
        const offsets = Array.from({ length: 5 }, (_, i) => offset + i * batchSize);
        const responses = await Promise.all(
          offsets.map((off) =>
            fetchJson<{
              data?: ShinigamiMangaItem[];
              meta?: { has_next?: boolean };
            }>(`${SHINIGAMI_BASE}/manga/list?limit=${batchSize}&offset=${off}`).catch(
              () => null
            )
          )
        );

        let shouldStop = false;
        for (const res of responses) {
          if (!res?.data?.length) {
            shouldStop = true;
            break;
          }
          items.push(...res.data);
          if (!res.meta?.has_next) {
            shouldStop = true;
            break;
          }
        }
        if (shouldStop) break;
        offset += 5 * batchSize;
      }

      const db = getDb();

      if (items.length > 0) {
        // Remove old Komiku-cached items when switching to Shinigami
        const komikuIds = new Set(
          db.works.filter((w) => w.source === "komiku").map((w) => w.id)
        );
        if (komikuIds.size > 0) {
          db.works = db.works.filter((w) => !komikuIds.has(w.id));
          db.chapters = db.chapters.filter((c) => !komikuIds.has(c.work_id));
        }

        items.forEach((item, idx) => {
          const work = upsertShinigamiManga(item, db, true);
          if (work && idx < 3) {
            work.is_featured = true;
          }
        });

        saveDb(db);
        lastCatalogSync = Date.now();
      }
    } catch (err) {
      lastCatalogError = Date.now();
      console.error(
        "Shinigami catalog sync error:",
        err instanceof Error ? err.message : err
      );
    } finally {
      catalogSyncPromise = null;
    }
  })();

  return catalogSyncPromise;
}

export async function syncShinigamiSearch(query: string): Promise<void> {
  const q = query.trim();
  if (!q) return;
  try {
    const res = await fetchJson<{ data?: ShinigamiMangaItem[] }>(
      `${SHINIGAMI_BASE}/manga/list?page=1&limit=50&q=${encodeURIComponent(q)}`
    );
    const items = res?.data ?? [];
    if (items.length > 0) {
      const db = getDb();
      items.forEach((item) => upsertShinigamiManga(item, db, false));
      saveDb(db);
    }
  } catch (err) {
    console.error(
      "Shinigami search sync error:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function syncShinigamiDetail(slug: string): Promise<void> {
  const db = getDb();
  const work = db.works.find((w) => w.slug === slug);
  if (!work || work.source !== "shinigami" || !work.external_id || work.synced_detail) {
    return;
  }

  try {
    const detailRes = await fetchJson<{ data?: ShinigamiMangaItem }>(
      `${SHINIGAMI_BASE}/manga/detail/${work.external_id}`
    );

    if (detailRes?.data) {
      upsertShinigamiManga(detailRes.data, db, false);
    }

    const chapterItems: ShinigamiChapterItem[] = [];
    let cursor: string | undefined;
    while (true) {
      const url = cursor
        ? `${SHINIGAMI_BASE}/chapter/${work.external_id}/list?limit=100&cursor=${encodeURIComponent(cursor)}`
        : `${SHINIGAMI_BASE}/chapter/${work.external_id}/list?limit=100`;
      const chRes = await fetchJson<{
        data?: ShinigamiChapterItem[];
        meta?: { has_next?: boolean; next_cursor?: string };
      }>(url);
      if (chRes?.data?.length) {
        chapterItems.push(...chRes.data);
      }
      if (!chRes?.meta?.has_next || !chRes.meta.next_cursor) {
        break;
      }
      cursor = chRes.meta.next_cursor;
    }
    const existingMap = new Map<number, ChapterRecord>();
    db.chapters
      .filter((c) => c.work_id === work.id)
      .forEach((c) => existingMap.set(c.chapter_number, c));

    for (const ch of chapterItems) {
      const chNum = Number(ch.chapter_number);
      if (Number.isNaN(chNum)) continue;
      const title =
        ch.chapter_title?.trim() || `Chapter ${chNum}`;
      const existing = existingMap.get(chNum);
      if (existing) {
        existing.title = title;
        existing.external_id = ch.chapter_id;
        if (ch.release_date) existing.published_at = ch.release_date;
        if (typeof ch.view_count === "number") existing.views_count = ch.view_count;
      } else {
        db.counters.chapter += 1;
        const rec: ChapterRecord = {
          id: db.counters.chapter,
          work_id: work.id,
          chapter_number: chNum,
          title,
          published_at: ch.release_date || work.updated_at,
          views_count: Number(ch.view_count) || 0,
          pages: null,
          content: null,
          pdf_url: null,
          external_id: ch.chapter_id,
        };
        db.chapters.push(rec);
        existingMap.set(chNum, rec);
      }
    }

    work.synced_detail = true;
    saveDb(db);
  } catch (err) {
    console.error(
      "Shinigami detail sync error:",
      err instanceof Error ? err.message : err
    );
  }
}

export async function syncShinigamiChapterPages(
  chapter: ChapterRecord
): Promise<void> {
  if (chapter.pages && chapter.pages.length > 0) return;
  if (!chapter.external_id) return;

  try {
    const res = await fetchJson<{ data?: ShinigamiChapterDetail }>(
      `${SHINIGAMI_BASE}/chapter/detail/${chapter.external_id}`
    );
    const detail = res?.data;
    if (!detail?.base_url || !detail.chapter?.path || !detail.chapter?.data) {
      return;
    }

    const base = detail.base_url.replace(/\/+$/, "");
    const path = detail.chapter.path.startsWith("/")
      ? detail.chapter.path
      : `/${detail.chapter.path}`;

    const pages = detail.chapter.data.map((file) => `${base}${path}${file}`);
    if (pages.length > 0) {
      chapter.pages = pages;
      const db = getDb();
      saveDb(db);
    }
  } catch (err) {
    console.error(
      "Shinigami chapter sync error:",
      err instanceof Error ? err.message : err
    );
  }
}
