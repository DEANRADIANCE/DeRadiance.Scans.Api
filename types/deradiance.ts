export type SectionType = "hiburan" | "edukasi";
export type WorkType = "comic" | "book";
export type WorkStatus = "ongoing" | "completed" | "hiatus";
export type UserRole = "pembaca";
export type ReactionType = "love" | "fire" | "mindblown" | "smart";

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  avatar_url?: string | null;
}

export interface StoredUser extends AuthUser {
  password_hash: string;
  created_at: string;
}

export interface Genre {
  id: number;
  name: string;
  slug: string;
  section: SectionType | "all";
}

export interface ChapterRecord {
  id: number;
  work_id: number;
  chapter_number: number;
  title: string;
  published_at: string | null;
  views_count: number;
  pages: string[] | null;
  content: string | null;
  pdf_url?: string | null;
  komiku_endpoint?: string | null;
  external_id?: string | null;
}

export interface WorkRecord {
  id: number;
  title: string;
  slug: string;
  type: WorkType;
  section: SectionType;
  author: string;
  artist: string | null;
  owner_user_id: number | null;
  synopsis: string;
  cover_url: string;
  banner_url: string | null;
  status: WorkStatus;
  rating: number;
  views_count: number;
  is_featured: boolean;
  release_year: number | null;
  language: string;
  genre_ids: number[];
  source?: "local" | "komiku" | "shinigami";
  komiku_synced_detail?: boolean;
  external_id?: string | null;
  synced_detail?: boolean;
  created_at: string;
  updated_at: string;
}

export interface CommentRecord {
  id: number;
  work_id: number;
  user_id: number;
  content: string;
  is_highlighted: boolean;
  highlighted_by_name: string | null;
  upvoter_keys: string[];
  created_at: string;
}

export interface ReadingHistoryRecord {
  id: number;
  actor_key: string;
  work_id: number;
  chapter_id: number;
  progress_percent: number;
  read_at: string;
}

export interface DeRadianceDatabase {
  users: StoredUser[];
  genres: Genre[];
  works: WorkRecord[];
  chapters: ChapterRecord[];
  bookmarks: Record<string, number[]>;
  work_upvotes: Record<string, string[]>;
  work_reactions: Record<string, Record<ReactionType, string[]>>;
  comments: CommentRecord[];
  reading_history: ReadingHistoryRecord[];
  counters: {
    user: number;
    genre: number;
    work: number;
    chapter: number;
    comment: number;
    history: number;
  };
}
