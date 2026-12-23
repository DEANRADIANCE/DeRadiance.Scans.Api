import fs from "fs";
import path from "path";
import { hashPassword } from "../helpers/auth";
import type {
  ChapterRecord,
  Genre,
  DeRadianceDatabase,
  WorkRecord,
} from "../types/deradiance";

const IS_VERCEL = Boolean(process.env.VERCEL);
const BUNDLED_DATA_DIR = path.resolve(__dirname, "..", "data");
const SEED_DB_PATH = path.join(BUNDLED_DATA_DIR, "db.json");
const DATA_DIR = IS_VERCEL ? path.join("/tmp", "deradiance-data") : BUNDLED_DATA_DIR;
const DB_PATH = path.join(DATA_DIR, "db.json");
const PUBLIC_DIR = path.resolve(__dirname, "..", "public");
const COVERS_DIR = IS_VERCEL
  ? path.join("/tmp", "deradiance-covers")
  : path.join(PUBLIC_DIR, "covers");
const UPLOADS_DIR = IS_VERCEL
  ? path.join("/tmp", "deradiance-uploads")
  : path.join(PUBLIC_DIR, "uploads");

function ensureDirs(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(COVERS_DIR, { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, "covers"), { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, "pdfs"), { recursive: true });
}

function writePlaceholderSvg(
  filename: string,
  title: string,
  subtitle: string,
  accent: string
): string {
  const safeTitle = title.replace(/[<>&"]/g, "");
  const safeSub = subtitle.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="680" viewBox="0 0 480 680">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="${accent}"/>
    </linearGradient>
  </defs>
  <rect width="480" height="680" fill="url(#bg)"/>
  <rect x="28" y="28" width="424" height="624" rx="18" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>
  <text x="48" y="90" fill="rgba(255,255,255,0.75)" font-family="sans-serif" font-size="18" font-weight="700" letter-spacing="3">DeRadiance.Scans</text>
  <text x="48" y="340" fill="#ffffff" font-family="sans-serif" font-size="34" font-weight="800">${safeTitle.slice(0, 22)}</text>
  <text x="48" y="388" fill="rgba(255,255,255,0.8)" font-family="sans-serif" font-size="18">${safeSub.slice(0, 34)}</text>
</svg>`;
  fs.writeFileSync(path.join(COVERS_DIR, filename), svg, "utf8");
  return `/covers/${filename}`;
}

function writeComicPageSvg(
  filename: string,
  workTitle: string,
  chapterNum: number,
  pageNum: number
): string {
  const safeTitle = workTitle.replace(/[<>&"]/g, "");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1120" viewBox="0 0 800 1120">
  <rect width="800" height="1120" fill="#111827"/>
  <rect x="30" y="30" width="740" height="320" rx="12" fill="#1e293b" stroke="#334155" stroke-width="3"/>
  <rect x="30" y="375" width="355" height="340" rx="12" fill="#1f2937" stroke="#334155" stroke-width="3"/>
  <rect x="415" y="375" width="355" height="340" rx="12" fill="#1f2937" stroke="#334155" stroke-width="3"/>
  <rect x="30" y="740" width="740" height="340" rx="12" fill="#0f172a" stroke="#e11d48" stroke-width="3"/>
  <text x="60" y="190" fill="#f8fafc" font-family="sans-serif" font-size="28" font-weight="700">${safeTitle} — Ch. ${chapterNum}</text>
  <text x="60" y="230" fill="#94a3b8" font-family="sans-serif" font-size="20">Halaman Komik #${pageNum}</text>
  <text x="60" y="920" fill="#fda4af" font-family="sans-serif" font-size="24" font-weight="600">"Petualangan baru baru saja dimulai..."</text>
</svg>`;
  fs.writeFileSync(path.join(COVERS_DIR, filename), svg, "utf8");
  return `/covers/${filename}`;
}

function createInitialDb(): DeRadianceDatabase {
  ensureDirs();
  const now = new Date().toISOString();
  const hourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  const dayAgo = new Date(Date.now() - 86400 * 1000).toISOString();

  const defaultPass = hashPassword("password123");

  const users = [
    {
      id: 1,
      name: "Super Admin",
      email: "admin@deradiance.scans",
      role: "pembaca" as const,
      avatar_url: null,
      password_hash: defaultPass,
      created_at: dayAgo,
    },
    {
      id: 2,
      name: "Raka Author",
      email: "author@deradiance.scans",
      role: "pembaca" as const,
      avatar_url: null,
      password_hash: defaultPass,
      created_at: dayAgo,
    },
    {
      id: 3,
      name: "Unknown Reader",
      email: "pembaca@deradiance.scans",
      role: "pembaca" as const,
      avatar_url: null,
      password_hash: defaultPass,
      created_at: dayAgo,
    },
  ];

  const genres: Genre[] = [
    { id: 1, name: "Action", slug: "action", section: "hiburan" },
    { id: 2, name: "Fantasy", slug: "fantasy", section: "hiburan" },
    { id: 3, name: "Romance", slug: "romance", section: "hiburan" },
    { id: 4, name: "Mystery", slug: "mystery", section: "hiburan" },
    { id: 5, name: "Sains", slug: "sains", section: "edukasi" },
    { id: 6, name: "Pemrograman", slug: "pemrograman", section: "edukasi" },
    { id: 7, name: "Sejarah", slug: "sejarah", section: "edukasi" },
    { id: 8, name: "Ekonomi", slug: "ekonomi", section: "edukasi" },
  ];

  const c1 = writePlaceholderSvg("pendekar-langit.svg", "Pendekar Langit", "Komik Action & Fantasy", "#be123c");
  const c2 = writePlaceholderSvg("kronik-senja.svg", "Kronik Senja", "Komik Mystery & Romance", "#7c3aed");
  const c3 = writePlaceholderSvg("jejak-nusantara.svg", "Jejak Nusantara", "Novel Fantasi Epik", "#0f766e");
  const c4 = writePlaceholderSvg("komik-logika.svg", "Komik Logika Kode", "Edukasi Pemrograman", "#0284c7");
  const c5 = writePlaceholderSvg("kosmos-mini.svg", "Menjelajah Kosmos", "Buku Sains Populer", "#1d4ed8");
  const c6 = writePlaceholderSvg("ekonomi-anak-muda.svg", "Cerdas Finansial", "Buku Ekonomi Praktis", "#047857");

  const works: WorkRecord[] = [
    {
      id: 1,
      title: "Pendekar Langit Nusantara",
      slug: "pendekar-langit-nusantara",
      type: "comic",
      section: "hiburan",
      author: "Raka Author",
      artist: "Bima Studio",
      owner_user_id: 2,
      synopsis:
        "Di dunia kepulauan melayang, seorang pendekar muda bernama Arka menemukan pusaka kuno yang mampu membangkitkan kekuatan angin.",
      cover_url: c1,
      banner_url: c1,
      status: "ongoing",
      rating: 4.9,
      views_count: 15420,
      is_featured: true,
      release_year: 2026,
      language: "Indonesia",
      genre_ids: [1, 2],
      created_at: dayAgo,
      updated_at: now,
    },
    {
      id: 2,
      title: "Kronik Kota Senja",
      slug: "kronik-kota-senja",
      type: "comic",
      section: "hiburan",
      author: "Raka Author",
      artist: "Nadia Ink",
      owner_user_id: 2,
      synopsis:
        "Misteri hilangnya waktu setiap pukul enam sore di Kota Senja membawa seorang detektif muda ke jaringan rahasia bawah tanah.",
      cover_url: c2,
      banner_url: c2,
      status: "ongoing",
      rating: 4.7,
      views_count: 9830,
      is_featured: true,
      release_year: 2026,
      language: "Indonesia",
      genre_ids: [3, 4],
      created_at: dayAgo,
      updated_at: hourAgo,
    },
    {
      id: 3,
      title: "Jejak Samudra Nusantara",
      slug: "jejak-samudra-nusantara",
      type: "book",
      section: "hiburan",
      author: "Raka Author",
      artist: null,
      owner_user_id: 2,
      synopsis:
        "Novel petualangan maritim tentang pelaut muda yang mengarungi tujuh lautan demi menyatukan peta kuno yang terpecah.",
      cover_url: c3,
      banner_url: c3,
      status: "completed",
      rating: 4.8,
      views_count: 7210,
      is_featured: false,
      release_year: 2025,
      language: "Indonesia",
      genre_ids: [1, 2],
      created_at: dayAgo,
      updated_at: dayAgo,
    },
    {
      id: 4,
      title: "Komik Logika & Algoritma",
      slug: "komik-logika-dan-algoritma",
      type: "comic",
      section: "edukasi",
      author: "Raka Author",
      artist: "DeRadiance.Scans Edu Lab",
      owner_user_id: 2,
      synopsis:
        "Belajar struktur data, loop, dan rekursi lewat petualangan visual yang seru dan mudah dipahami pemula.",
      cover_url: c4,
      banner_url: c4,
      status: "ongoing",
      rating: 4.9,
      views_count: 12100,
      is_featured: true,
      release_year: 2026,
      language: "Indonesia",
      genre_ids: [5, 6],
      created_at: dayAgo,
      updated_at: now,
    },
    {
      id: 5,
      title: "Menjelajah Kosmos & Fisika",
      slug: "menjelajah-kosmos-dan-fisika",
      type: "book",
      section: "edukasi",
      author: "Dr. Dimas Pratama",
      artist: null,
      owner_user_id: 1,
      synopsis:
        "Panduan populer memahami lubang hitam, relativitas, dan asal-usul alam semesta dengan bahasa yang ringan.",
      cover_url: c5,
      banner_url: c5,
      status: "completed",
      rating: 4.8,
      views_count: 6450,
      is_featured: true,
      release_year: 2025,
      language: "Indonesia",
      genre_ids: [5, 7],
      created_at: dayAgo,
      updated_at: hourAgo,
    },
    {
      id: 6,
      title: "Cerdas Finansial Sejak Dini",
      slug: "cerdas-finansial-sejak-dini",
      type: "book",
      section: "edukasi",
      author: "Super Admin",
      artist: null,
      owner_user_id: 1,
      synopsis:
        "Dasar-dasar manajemen keuangan pribadi, inflasi, dan investasi jangka panjang untuk pelajar dan mahasiswa.",
      cover_url: c6,
      banner_url: c6,
      status: "ongoing",
      rating: 4.6,
      views_count: 5190,
      is_featured: false,
      release_year: 2026,
      language: "Indonesia",
      genre_ids: [8],
      created_at: dayAgo,
      updated_at: dayAgo,
    },
  ];

  const chapters: ChapterRecord[] = [
    {
      id: 1,
      work_id: 1,
      chapter_number: 1,
      title: "Awal Kebangkitan Angin",
      published_at: dayAgo,
      views_count: 8200,
      pages: [
        writeComicPageSvg("w1-c1-p1.svg", "Pendekar Langit", 1, 1),
        writeComicPageSvg("w1-c1-p2.svg", "Pendekar Langit", 1, 2),
        writeComicPageSvg("w1-c1-p3.svg", "Pendekar Langit", 1, 3),
      ],
      content: null,
      pdf_url: null,
    },
    {
      id: 2,
      work_id: 1,
      chapter_number: 2,
      title: "Ujian Gerbang Awan",
      published_at: now,
      views_count: 7220,
      pages: [
        writeComicPageSvg("w1-c2-p1.svg", "Pendekar Langit", 2, 1),
        writeComicPageSvg("w1-c2-p2.svg", "Pendekar Langit", 2, 2),
      ],
      content: null,
      pdf_url: null,
    },
    {
      id: 3,
      work_id: 2,
      chapter_number: 1,
      title: "Jam Enam yang Hilang",
      published_at: hourAgo,
      views_count: 5100,
      pages: [
        writeComicPageSvg("w2-c1-p1.svg", "Kronik Senja", 1, 1),
        writeComicPageSvg("w2-c1-p2.svg", "Kronik Senja", 1, 2),
      ],
      content: null,
      pdf_url: null,
    },
    {
      id: 4,
      work_id: 3,
      chapter_number: 1,
      title: "Pelabuhan Pertama",
      published_at: dayAgo,
      views_count: 4200,
      pages: null,
      content:
        "Angin timur bertiup kencang ketika kapal layar Nusantara meninggalkan dermaga.\n\nDi tangan kanan Arga, gulungan peta kulit tua itu bergetar pelan, seolah memanggil pulau-pulau yang belum pernah terjamah manusia. Perjalanan ini bukan sekadar mencari harta karun, melainkan merangkai kembali sejarah yang sengaja dihapus dari catatan kerajaan.",
      pdf_url: null,
    },
    {
      id: 5,
      work_id: 4,
      chapter_number: 1,
      title: "Apa Itu Algoritma?",
      published_at: now,
      views_count: 6800,
      pages: [
        writeComicPageSvg("w4-c1-p1.svg", "Komik Logika", 1, 1),
        writeComicPageSvg("w4-c1-p2.svg", "Komik Logika", 1, 2),
      ],
      content: null,
      pdf_url: null,
    },
    {
      id: 6,
      work_id: 5,
      chapter_number: 1,
      title: "Cahaya dari Masa Lalu",
      published_at: hourAgo,
      views_count: 3900,
      pages: null,
      content:
        "Setiap kali kita menatap bintang di langit malam, kita sebenarnya sedang melihat masa lalu.\n\nCahaya bergerak dengan kecepatan sekitar 300.000 kilometer per detik. Artinya, cahaya dari matahari membutuhkan waktu sekitar 8 menit 20 detik untuk sampai ke Bumi, sementara cahaya dari galaksi Andromeda membutuhkan 2,5 juta tahun!",
      pdf_url: null,
    },
    {
      id: 7,
      work_id: 6,
      chapter_number: 1,
      title: "Mengenal Arus Kas Pribadi",
      published_at: dayAgo,
      views_count: 2900,
      pages: null,
      content:
        "Langkah pertama menuju kebebasan finansial bukanlah mencari penghasilan besar secara instan, melainkan memahami ke mana perginya setiap rupiah yang kita hasilkan.\n\nAturan sederhana 50/30/20 membantu membagi kebutuhan pokok, keinginan, dan tabungan/investasi secara seimbang.",
      pdf_url: null,
    },
  ];

  return {
    users,
    genres,
    works,
    chapters,
    bookmarks: {},
    work_upvotes: { "1": ["user:3"] },
    work_reactions: {},
    comments: [
      {
        id: 1,
        work_id: 1,
        user_id: 3,
        content: "Keren banget art-nya! Ditunggu chapter berikutnya min.",
        is_highlighted: true,
        highlighted_by_name: "Raka Author",
        upvoter_keys: ["user:2"],
        created_at: hourAgo,
      },
    ],
    reading_history: [],
    counters: {
      user: 3,
      genre: 8,
      work: 6,
      chapter: 7,
      comment: 1,
      history: 0,
    },
  };
}

let cachedDb: DeRadianceDatabase | null = null;

function normalizeReaderOnlyDb(db: DeRadianceDatabase): boolean {
  let changed = false;
  for (const user of db.users) {
    if (user.role !== "pembaca") {
      user.role = "pembaca";
      changed = true;
    }
    if (user.name === "Siti Pembaca" || user.name === "Unknown Pembaca") {
      user.name = "Unknown Reader";
      changed = true;
    }
  }
  return changed;
}

let initPromise: Promise<DeRadianceDatabase> | null = null;

export async function initDb(): Promise<DeRadianceDatabase> {
  if (cachedDb) return cachedDb;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    ensureDirs();

    const candidatePaths = IS_VERCEL ? [DB_PATH, SEED_DB_PATH] : [DB_PATH];
    for (const filePath of candidatePaths) {
      if (fs.existsSync(filePath)) {
        try {
          const raw = fs.readFileSync(filePath, "utf8");
          cachedDb = JSON.parse(raw) as DeRadianceDatabase;
          const normalized = normalizeReaderOnlyDb(cachedDb);
          if (normalized || (IS_VERCEL && filePath === SEED_DB_PATH)) {
            saveDb(cachedDb);
          }
          return cachedDb;
        } catch {
          // Fallback to next candidate or fresh seed if corrupted
        }
      }
    }

    cachedDb = createInitialDb();
    saveDb(cachedDb);
    return cachedDb;
  })();

  return initPromise;
}

export function getDb(): DeRadianceDatabase {
  ensureDirs();
  if (cachedDb) return cachedDb;
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, "utf8");
      cachedDb = JSON.parse(raw) as DeRadianceDatabase;
      return cachedDb;
    } catch {
      // Fallback to fresh seed if corrupted
    }
  }
  cachedDb = createInitialDb();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: DeRadianceDatabase): void {
  ensureDirs();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), "utf8");
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function getUploadPaths() {
  ensureDirs();
  return {
    coversDir: path.join(UPLOADS_DIR, "covers"),
    pdfsDir: path.join(UPLOADS_DIR, "pdfs"),
  };
}
