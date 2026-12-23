import { Router, Response } from "express";
import { getDb, saveDb } from "../data/store";
import { hashPassword, signToken, toPublicUser, verifyPassword } from "../helpers/auth";
import {
  syncShinigamiCatalog,
  syncShinigamiChapterPages,
  syncShinigamiDetail,
  syncShinigamiSearch,
} from "../helpers/shinigamiSync";
import {
  attachAuthContext,
  AuthenticatedRequest,
  requireAuth,
} from "../middleware/auth";
import type {
  ChapterRecord,
  CommentRecord,
  Genre,
  ReactionType,
  SectionType,
  UserRole,
  WorkRecord,
} from "../types/deradiance";

const router = Router();
router.use(attachAuthContext);

const REACTION_TYPES: ReactionType[] = ["love", "fire", "mindblown", "smart"];

function serializeWork(work: WorkRecord, includeAllChapters = false) {
  const db = getDb();
  const genres: Genre[] = work.genre_ids
    .map((id) => db.genres.find((g) => g.id === id))
    .filter((g): g is Genre => Boolean(g));

  const workChapters = db.chapters
    .filter((c) => c.work_id === work.id)
    .sort((a, b) => b.chapter_number - a.chapter_number)
    .map((c) => ({
      id: c.id,
      chapter_number: c.chapter_number,
      title: c.title,
      published_at: c.published_at,
      views_count: c.views_count,
    }));

  return {
    id: work.id,
    title: work.title,
    slug: work.slug,
    type: work.type,
    section: work.section,
    author: work.author,
    artist: work.artist,
    synopsis: work.synopsis,
    cover_url: work.cover_url,
    banner_url: work.banner_url,
    status: work.status,
    rating: work.rating,
    views_count: work.views_count,
    is_featured: work.is_featured,
    release_year: work.release_year,
    language: work.language,
    chapters_count: workChapters.length,
    genres,
    latest_chapters: workChapters.slice(0, 3),
    ...(includeAllChapters ? { chapters: workChapters } : {}),
  };
}

function serializeComment(comment: CommentRecord, actorKey: string) {
  const db = getDb();
  const author = db.users.find((u) => u.id === comment.user_id);
  return {
    id: comment.id,
    work_id: comment.work_id,
    content: comment.content,
    is_highlighted: comment.is_highlighted,
    highlighted_by_name: comment.highlighted_by_name,
    upvotes_count: comment.upvoter_keys.length,
    user_upvoted: comment.upvoter_keys.includes(actorKey),
    created_at: comment.created_at,
    user: {
      id: author?.id ?? 0,
      name: author?.name ?? "Pengguna",
      role: "pembaca" as UserRole,
    },
  };
}

// ==========================================
// PUBLIC CATALOG & READER ROUTES
// ==========================================

router.get("/home", async (req: AuthenticatedRequest, res: Response) => {
  const section: SectionType =
    req.query.section === "edukasi" ? "edukasi" : "hiburan";
  if (section === "hiburan") {
    await syncShinigamiCatalog();
  }
  const db = getDb();

  const sectionWorks = db.works.filter((w) => w.section === section);
  const featured = sectionWorks
    .filter((w) => w.is_featured)
    .map((w) => serializeWork(w));

  const latest_updates = [...sectionWorks]
    .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
    .slice(0, 12)
    .map((w) => serializeWork(w));

  const popular_weekly = [...sectionWorks]
    .sort((a, b) => b.views_count - a.views_count)
    .slice(0, 10)
    .map((w) => serializeWork(w));

  const genres = db.genres.filter(
    (g) => g.section === section || g.section === "all"
  );

  const sectionWorkIds = new Set(sectionWorks.map((w) => w.id));
  const totalChapters = db.chapters.filter((c) =>
    sectionWorkIds.has(c.work_id)
  ).length;

  res.json({
    section,
    featured: featured.length > 0 ? featured : latest_updates.slice(0, 3),
    latest_updates,
    popular_weekly,
    genres,
    stats: {
      total_works: sectionWorks.length,
      total_comics: sectionWorks.filter((w) => w.type === "comic").length,
      total_books: sectionWorks.filter((w) => w.type === "book").length,
      total_chapters: totalChapters,
    },
  });
});

router.get("/genres", async (req: AuthenticatedRequest, res: Response) => {
  await syncShinigamiCatalog();
  const db = getDb();
  const section = req.query.section as string | undefined;
  const genres =
    section === "hiburan" || section === "edukasi"
      ? db.genres.filter((g) => g.section === section || g.section === "all")
      : db.genres;
  res.json(genres);
});

router.get("/works", async (req: AuthenticatedRequest, res: Response) => {
  const section = req.query.section as string | undefined;
  const type = req.query.type as string | undefined;
  const genreSlug = req.query.genre as string | undefined;
  const status = req.query.status as string | undefined;
  const sort = (req.query.sort as string) || "latest";
  const q = ((req.query.q as string) || "").trim().toLowerCase();
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.max(1, Math.min(50, Number(req.query.per_page) || 16));

  if (section !== "edukasi" && type !== "book") {
    await syncShinigamiCatalog();
    if (q) {
      await syncShinigamiSearch(q);
    }
  }
  const db = getDb();

  let items = [...db.works];

  if (section === "hiburan" || section === "edukasi") {
    items = items.filter((w) => w.section === section);
  }
  if (type === "comic" || type === "book") {
    items = items.filter((w) => w.type === type);
  }
  if (status === "ongoing" || status === "completed" || status === "hiatus") {
    items = items.filter((w) => w.status === status);
  }
  if (genreSlug) {
    const genreObj = db.genres.find((g) => g.slug === genreSlug);
    if (genreObj) {
      items = items.filter((w) => w.genre_ids.includes(genreObj.id));
    } else {
      items = [];
    }
  }
  if (q) {
    items = items.filter(
      (w) =>
        w.title.toLowerCase().includes(q) ||
        w.author.toLowerCase().includes(q) ||
        w.synopsis.toLowerCase().includes(q)
    );
  }

  if (sort === "popular") {
    items.sort((a, b) => b.views_count - a.views_count);
  } else if (sort === "rating") {
    items.sort((a, b) => b.rating - a.rating);
  } else {
    items.sort(
      (a, b) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
    );
  }

  const total = items.length;
  const last_page = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, last_page);
  const offset = (safePage - 1) * perPage;
  const paginated = items.slice(offset, offset + perPage).map((w) => serializeWork(w));

  res.json({
    data: paginated,
    current_page: safePage,
    last_page,
    total,
    per_page: perPage,
  });
});

router.get("/works/:slug", async (req: AuthenticatedRequest, res: Response) => {
  let db = getDb();
  let work = db.works.find((w) => w.slug === req.params.slug);
  if (!work) {
    await syncShinigamiCatalog();
    db = getDb();
    work = db.works.find((w) => w.slug === req.params.slug);
  }
  if (!work) {
    res.status(404).json({ message: "Karya tidak ditemukan." });
    return;
  }

  if (work.source === "shinigami" && !work.synced_detail) {
    await syncShinigamiDetail(work.slug);
    db = getDb();
    work = db.works.find((w) => w.slug === req.params.slug)!;
  }

  const actorKey = req.actorKey ?? "client:anon";
  const bookmarkedIds = db.bookmarks[actorKey] ?? [];
  const is_bookmarked = bookmarkedIds.includes(work.id);

  const historyEntry = db.reading_history
    .filter((h) => h.actor_key === actorKey && h.work_id === work.id)
    .sort((a, b) => new Date(b.read_at).getTime() - new Date(a.read_at).getTime())[0];

  const lastChapter = historyEntry
    ? db.chapters.find((c) => c.id === historyEntry.chapter_id)
    : null;

  res.json({
    work: serializeWork(work, true),
    is_bookmarked,
    last_read_chapter: lastChapter
      ? {
          chapter_number: lastChapter.chapter_number,
          title: lastChapter.title,
        }
      : null,
  });
});

router.get(
  "/works/:slug/chapters/:chapterNumber",
  async (req: AuthenticatedRequest, res: Response) => {
    let db = getDb();
    let work = db.works.find((w) => w.slug === req.params.slug);
    if (!work) {
      res.status(404).json({ message: "Karya tidak ditemukan." });
      return;
    }

    if (work.source === "shinigami" && !work.synced_detail) {
      await syncShinigamiDetail(work.slug);
      db = getDb();
      work = db.works.find((w) => w.slug === req.params.slug)!;
    }

    const chapterNum = Number(req.params.chapterNumber);
    const workChapters = db.chapters
      .filter((c) => c.work_id === work.id)
      .sort((a, b) => a.chapter_number - b.chapter_number);

    const idx = workChapters.findIndex((c) => c.chapter_number === chapterNum);
    if (idx === -1) {
      res.status(404).json({ message: "Chapter tidak ditemukan." });
      return;
    }

    const chapter = workChapters[idx];
    if ((!chapter.pages || chapter.pages.length === 0) && chapter.external_id) {
      await syncShinigamiChapterPages(chapter);
    }
    const prevChapter = idx > 0 ? workChapters[idx - 1] : null;
    const nextChapter = idx < workChapters.length - 1 ? workChapters[idx + 1] : null;

    // Increment views & save reading history
    chapter.views_count += 1;
    work.views_count += 1;

    const actorKey = req.actorKey ?? "client:anon";
    const existingHistory = db.reading_history.find(
      (h) => h.actor_key === actorKey && h.work_id === work.id
    );
    const now = new Date().toISOString();
    if (existingHistory) {
      existingHistory.chapter_id = chapter.id;
      existingHistory.progress_percent = 100;
      existingHistory.read_at = now;
    } else {
      db.counters.history += 1;
      db.reading_history.push({
        id: db.counters.history,
        actor_key: actorKey,
        work_id: work.id,
        chapter_id: chapter.id,
        progress_percent: 100,
        read_at: now,
      });
    }
    saveDb(db);

    const summarize = (c: ChapterRecord) => ({
      id: c.id,
      chapter_number: c.chapter_number,
      title: c.title,
      published_at: c.published_at,
      views_count: c.views_count,
    });

    res.json({
      work: {
        id: work.id,
        title: work.title,
        slug: work.slug,
        type: work.type,
        section: work.section,
        author: work.author,
        cover_url: work.cover_url,
      },
      chapter,
      prev_chapter: prevChapter ? summarize(prevChapter) : null,
      next_chapter: nextChapter ? summarize(nextChapter) : null,
      chapters: workChapters.map(summarize),
    });
  }
);

// ==========================================
// BOOKMARKS & READING HISTORY
// ==========================================

router.get("/bookmarks", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const actorKey = req.actorKey ?? "client:anon";
  const ids = db.bookmarks[actorKey] ?? [];
  const data = db.works
    .filter((w) => ids.includes(w.id))
    .map((w) => serializeWork(w));
  res.json({ data });
});

router.post("/bookmarks/toggle", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const workId = Number(req.body?.work_id);
  const work = db.works.find((w) => w.id === workId);
  if (!work) {
    res.status(404).json({ message: "Karya tidak ditemukan." });
    return;
  }

  const actorKey = req.actorKey ?? "client:anon";
  const list = db.bookmarks[actorKey] ?? [];
  const exists = list.includes(workId);
  db.bookmarks[actorKey] = exists
    ? list.filter((id) => id !== workId)
    : [...list, workId];
  saveDb(db);

  res.json({ bookmarked: !exists });
});

router.get("/history", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const actorKey = req.actorKey ?? "client:anon";
  const data = db.reading_history
    .filter((h) => h.actor_key === actorKey)
    .sort((a, b) => new Date(b.read_at).getTime() - new Date(a.read_at).getTime())
    .map((h) => {
      const work = db.works.find((w) => w.id === h.work_id);
      const chapter = db.chapters.find((c) => c.id === h.chapter_id);
      if (!work || !chapter) return null;
      return {
        id: h.id,
        work_id: h.work_id,
        chapter_id: h.chapter_id,
        progress_percent: h.progress_percent,
        read_at: h.read_at,
        work: serializeWork(work),
        chapter: {
          id: chapter.id,
          chapter_number: chapter.chapter_number,
          title: chapter.title,
          published_at: chapter.published_at,
        },
      };
    })
    .filter(Boolean);

  res.json({ data });
});

// ==========================================
// AUTHENTICATION
// ==========================================

router.post("/auth/login", (req: AuthenticatedRequest, res: Response) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");

  if (!email || !password) {
    res.status(400).json({ message: "Email dan password wajib diisi." });
    return;
  }

  const db = getDb();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ message: "Email atau password salah." });
    return;
  }

  const publicUser = toPublicUser(user);
  const token = signToken(publicUser);
  res.json({ token, user: publicUser });
});

router.post("/auth/register", (req: AuthenticatedRequest, res: Response) => {
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const role: UserRole = "pembaca";

  if (!name || !email || password.length < 6) {
    res.status(400).json({
      message: "Nama, email, dan password (min. 6 karakter) wajib diisi.",
    });
    return;
  }

  const db = getDb();
  if (db.users.some((u) => u.email.toLowerCase() === email)) {
    res.status(409).json({ message: "Email sudah terdaftar." });
    return;
  }

  db.counters.user += 1;
  const newUser = {
    id: db.counters.user,
    name,
    email,
    role,
    avatar_url: null,
    password_hash: hashPassword(password),
    created_at: new Date().toISOString(),
  };
  db.users.push(newUser);
  saveDb(db);

  const publicUser = toPublicUser(newUser);
  const token = signToken(publicUser);
  res.status(201).json({ token, user: publicUser });
});

router.get("/auth/me", requireAuth, (req: AuthenticatedRequest, res: Response) => {
  res.json({ user: req.authUser });
});

// ==========================================
// INTERACTIONS (UPVOTES, REACTIONS, COMMENTS)
// ==========================================

router.get("/works/:slug/interactions", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const work = db.works.find((w) => w.slug === req.params.slug);
  if (!work) {
    res.status(404).json({ message: "Karya tidak ditemukan." });
    return;
  }

  const actorKey = req.actorKey ?? "client:anon";
  const workKey = String(work.id);
  const upvoters = db.work_upvotes[workKey] ?? [];
  const rawReactions = db.work_reactions[workKey] ?? {
    love: [],
    fire: [],
    mindblown: [],
    smart: [],
  };

  const reactions: Record<ReactionType, number> = {
    love: rawReactions.love?.length ?? 0,
    fire: rawReactions.fire?.length ?? 0,
    mindblown: rawReactions.mindblown?.length ?? 0,
    smart: rawReactions.smart?.length ?? 0,
  };

  const user_reactions = REACTION_TYPES.filter((type) =>
    (rawReactions[type] ?? []).includes(actorKey)
  );

  const comments = db.comments
    .filter((c) => c.work_id === work.id)
    .sort((a, b) => {
      if (a.is_highlighted !== b.is_highlighted) {
        return a.is_highlighted ? -1 : 1;
      }
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    })
    .map((c) => serializeComment(c, actorKey));

  res.json({
    upvotes_count: upvoters.length,
    user_upvoted: upvoters.includes(actorKey),
    reactions,
    user_reactions,
    comments,
  });
});

router.post("/works/:slug/upvote", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const work = db.works.find((w) => w.slug === req.params.slug);
  if (!work) {
    res.status(404).json({ message: "Karya tidak ditemukan." });
    return;
  }

  const actorKey = req.actorKey ?? "client:anon";
  const workKey = String(work.id);
  const list = db.work_upvotes[workKey] ?? [];
  const exists = list.includes(actorKey);
  db.work_upvotes[workKey] = exists
    ? list.filter((k) => k !== actorKey)
    : [...list, actorKey];
  saveDb(db);

  res.json({
    upvoted: !exists,
    upvotes_count: db.work_upvotes[workKey].length,
  });
});

router.post("/works/:slug/react", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const work = db.works.find((w) => w.slug === req.params.slug);
  if (!work) {
    res.status(404).json({ message: "Karya tidak ditemukan." });
    return;
  }

  const reaction = req.body?.reaction as ReactionType;
  if (!REACTION_TYPES.includes(reaction)) {
    res.status(400).json({ message: "Jenis reaction tidak valid." });
    return;
  }

  const actorKey = req.actorKey ?? "client:anon";
  const workKey = String(work.id);
  if (!db.work_reactions[workKey]) {
    db.work_reactions[workKey] = {
      love: [],
      fire: [],
      mindblown: [],
      smart: [],
    };
  }
  const list = db.work_reactions[workKey][reaction] ?? [];
  const exists = list.includes(actorKey);
  db.work_reactions[workKey][reaction] = exists
    ? list.filter((k) => k !== actorKey)
    : [...list, actorKey];
  saveDb(db);

  res.json({ reaction, active: !exists });
});

router.post(
  "/works/:slug/comments",
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const work = db.works.find((w) => w.slug === req.params.slug);
    if (!work) {
      res.status(404).json({ message: "Karya tidak ditemukan." });
      return;
    }

    const content = String(req.body?.content || "").trim();
    if (!content) {
      res.status(400).json({ message: "Komentar tidak boleh kosong." });
      return;
    }

    db.counters.comment += 1;
    const comment: CommentRecord = {
      id: db.counters.comment,
      work_id: work.id,
      user_id: req.authUser!.id,
      content,
      is_highlighted: false,
      highlighted_by_name: null,
      upvoter_keys: [],
      created_at: new Date().toISOString(),
    };
    db.comments.push(comment);
    saveDb(db);

    res.status(201).json({
      comment: serializeComment(comment, req.actorKey ?? `user:${req.authUser!.id}`),
    });
  }
);

router.post("/comments/:id/upvote", (req: AuthenticatedRequest, res: Response) => {
  const db = getDb();
  const comment = db.comments.find((c) => c.id === Number(req.params.id));
  if (!comment) {
    res.status(404).json({ message: "Komentar tidak ditemukan." });
    return;
  }

  const actorKey = req.actorKey ?? "client:anon";
  const exists = comment.upvoter_keys.includes(actorKey);
  comment.upvoter_keys = exists
    ? comment.upvoter_keys.filter((k) => k !== actorKey)
    : [...comment.upvoter_keys, actorKey];
  saveDb(db);

  res.json({
    upvoted: !exists,
    upvotes_count: comment.upvoter_keys.length,
  });
});

router.delete(
  "/comments/:id",
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    const db = getDb();
    const idx = db.comments.findIndex((c) => c.id === Number(req.params.id));
    if (idx === -1) {
      res.status(404).json({ message: "Komentar tidak ditemukan." });
      return;
    }

    const comment = db.comments[idx];
    if (comment.user_id !== req.authUser!.id) {
      res.status(403).json({ message: "Tidak diizinkan menghapus komentar ini." });
      return;
    }

    db.comments.splice(idx, 1);
    saveDb(db);
    res.json({ message: "Komentar berhasil dihapus." });
  }
);

export default router;
