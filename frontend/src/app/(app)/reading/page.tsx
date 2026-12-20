"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { api } from "@/lib/api";

const READING_COLOR = "#EAB308";
const READING_DIM = "rgba(234,179,8,0.15)";
const READING_BORDER = "rgba(234,179,8,0.35)";

// ── Types ──────────────────────────────────────────────────────────────────────

interface Book {
  id: string;
  title: string;
  author: string | null;
  open_library_id: string | null;
  cover_url: string | null;
  total_pages: number | null;
  genre: string | null;
  status: string;
  current_page: number | null;
  started_at: string | null;
  finished_at: string | null;
  rating: number | null;
  user_note: string | null;
  created_at: string;
  // detail only
  sessions?: ReadingSessionData[];
  total_pages_read?: number;
}

interface ReadingSessionData {
  id: string;
  book_id: string;
  session_date: string;
  pages_start: number | null;
  pages_end: number | null;
  pages_read: number;
  duration_seconds: number | null;
  notes: string | null;
  created_at: string;
}

interface ReadingStats {
  books_finished_this_year: number;
  pages_this_week: number;
  calendar: Record<string, number>;
  genre_breakdown: Record<string, number>;
  top_authors: { author: string; count: number }[];
  annual_goal: {
    goal_books: number;
    finished: number;
    pct: number;
    completed_at: string | null;
    xp_awarded: boolean;
  } | null;
}

interface LibrarianRec {
  title: string;
  author: string;
  pitch: string;
  cover_url: string | null;
}

interface LibrarianResult {
  sage_intro: string;
  recommendations: LibrarianRec[];
}

interface OLResult {
  open_library_id: string | null;
  title: string;
  author: string | null;
  cover_url: string | null;
  total_pages: number | null;
  genre: string | null;
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function fmtDate(iso: string) {
  return new Date(iso + (iso.length === 10 ? "T12:00:00" : "")).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric",
  });
}

function progressPct(book: Book): number {
  if (!book.total_pages || !book.current_page) return 0;
  return Math.min(100, Math.round((book.current_page / book.total_pages) * 100));
}

const STATUS_LABELS: Record<string, string> = {
  want: "Want to Read",
  reading: "Reading",
  finished: "Finished",
  paused: "Paused",
  dnf: "DNF",
};

const STATUS_COLORS: Record<string, string> = {
  want: "#8A8FA8",
  reading: READING_COLOR,
  finished: "#22C55E",
  paused: "#A855F7",
  dnf: "#EF4444",
};

// ── Star Rating ────────────────────────────────────────────────────────────────

function StarRating({
  value, onChange, readonly = false,
}: { value: number | null; onChange?: (v: number) => void; readonly?: boolean }) {
  const [hover, setHover] = useState<number | null>(null);

  const display = hover ?? value ?? 0;

  return (
    <div className="flex gap-0.5" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((star) => {
        const full = display >= star;
        const half = !full && display >= star - 0.5;
        return (
          <div
            key={star}
            className="relative"
            style={{ width: 18, height: 18, cursor: readonly ? "default" : "pointer" }}
          >
            {/* half detection zones */}
            {!readonly && (
              <>
                <div
                  className="absolute inset-0 left-0"
                  style={{ width: "50%", zIndex: 1 }}
                  onMouseEnter={() => setHover(star - 0.5)}
                  onClick={() => onChange?.(star - 0.5)}
                />
                <div
                  className="absolute inset-0 right-0"
                  style={{ left: "50%", zIndex: 1 }}
                  onMouseEnter={() => setHover(star)}
                  onClick={() => onChange?.(star)}
                />
              </>
            )}
            <svg viewBox="0 0 20 20" width={18} height={18}>
              <defs>
                <linearGradient id={`star-${star}-${readonly}`}>
                  <stop offset="50%" stopColor={full || half ? READING_COLOR : "transparent"} />
                  <stop offset="50%" stopColor={full ? READING_COLOR : "transparent"} />
                </linearGradient>
              </defs>
              <polygon
                points="10,1 12.9,7 19.5,7.6 14.5,12 16.2,18.5 10,15 3.8,18.5 5.5,12 0.5,7.6 7.1,7"
                fill={full ? READING_COLOR : half ? `url(#star-${star}-${readonly})` : "none"}
                stroke={full || half ? READING_COLOR : "#4B5563"}
                strokeWidth={1.5}
              />
            </svg>
          </div>
        );
      })}
    </div>
  );
}

// ── Cover Image ────────────────────────────────────────────────────────────────

// fill=true: fills parent container (use inside a sized div). fill=false: explicit width/height.
function BookCover({
  book, width, height, className = "", fill = false,
}: { book: Book | OLResult | LibrarianRec; width?: number; height?: number; className?: string; fill?: boolean }) {
  const [err, setErr] = useState(false);
  const cover = "cover_url" in book ? book.cover_url : null;
  const title = book.title;

  const sizeStyle = fill
    ? { width: "100%", height: "100%" }
    : { width: width ?? 64, height: height ?? 90, flexShrink: 0 as const };

  if (!cover || err) {
    return (
      <div
        className={`flex items-end justify-start p-1.5 ${className}`}
        style={{
          ...sizeStyle,
          background: `linear-gradient(145deg, rgba(234,179,8,0.3), rgba(234,179,8,0.08))`,
          border: `1px solid ${READING_BORDER}`,
          borderRadius: 4,
          overflow: "hidden",
        }}
      >
        <span style={{ fontSize: fill ? 9 : 10, color: READING_COLOR, lineHeight: 1.2, fontWeight: 700 }}>
          {title.slice(0, 35)}
        </span>
      </div>
    );
  }

  return (
    <img
      src={cover}
      alt={title}
      onError={() => setErr(true)}
      className={className}
      style={{ ...sizeStyle, objectFit: "cover", borderRadius: 4 }}
    />
  );
}

// ── Tab Button ─────────────────────────────────────────────────────────────────

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className="px-5 py-2 text-sm font-semibold rounded-xl transition-all"
      style={{
        background: active ? READING_DIM : "transparent",
        border: `1px solid ${active ? READING_BORDER : "rgba(255,255,255,0.06)"}`,
        color: active ? READING_COLOR : "#8A8FA8",
      }}
    >
      {children}
    </button>
  );
}

// ── Add Book Modal ──────────────────────────────────────────────────────────────

function AddBookModal({ onClose, onAdded }: { onClose: () => void; onAdded: (book: Book) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<OLResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    if (query.length < 2) { setResults([]); return; }
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api.searchBooks(query) as OLResult[];
        setResults(res);
      } catch { /* ignore */ } finally {
        setLoading(false); }
    }, 350);
    return () => clearTimeout(timer.current);
  }, [query]);

  const handleAdd = async (r: OLResult, status = "want") => {
    setAdding(r.title);
    try {
      const book = await api.addBook({
        title: r.title,
        author: r.author,
        open_library_id: r.open_library_id,
        cover_url: r.cover_url,
        total_pages: r.total_pages,
        genre: r.genre,
        status,
      }) as Book;
      onAdded(book);
      onClose();
    } catch { /* ignore */ } finally {
      setAdding(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }}>
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
        className="w-full max-w-lg rounded-2xl p-6"
        style={{ background: "#12151c", border: `1px solid ${READING_BORDER}` }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold" style={{ color: READING_COLOR }}>Add a Book</h2>
          <button onClick={onClose} style={{ color: "#8A8FA8" }}>✕</button>
        </div>

        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by title or author..."
          className="w-full rounded-xl px-4 py-3 text-sm outline-none mb-4"
          style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#f0f0f0" }}
        />

        {loading && <div className="text-center py-4" style={{ color: "#8A8FA8" }}>Searching Open Library...</div>}

        <div className="space-y-2 max-h-80 overflow-y-auto">
          {results.map((r) => (
            <div
              key={`${r.title}-${r.author}`}
              className="flex items-center gap-3 rounded-xl p-3"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
            >
              <BookCover book={r} width={40} height={56} />
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm truncate" style={{ color: "#f0f0f0" }}>{r.title}</div>
                <div className="text-xs truncate" style={{ color: "#8A8FA8" }}>
                  {r.author || "Unknown"}{r.total_pages ? ` · ${r.total_pages}p` : ""}
                </div>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button
                  onClick={() => handleAdd(r, "want")}
                  disabled={adding === r.title}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold"
                  style={{ background: "rgba(234,179,8,0.15)", color: READING_COLOR, border: `1px solid ${READING_BORDER}` }}
                >
                  {adding === r.title ? "..." : "Want"}
                </button>
                <button
                  onClick={() => handleAdd(r, "reading")}
                  disabled={adding === r.title}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold"
                  style={{ background: "rgba(34,197,94,0.15)", color: "#22C55E", border: "1px solid rgba(34,197,94,0.3)" }}
                >
                  Reading
                </button>
              </div>
            </div>
          ))}
          {!loading && query.length >= 2 && results.length === 0 && (
            <div className="text-center py-4 text-sm" style={{ color: "#8A8FA8" }}>No results found</div>
          )}
        </div>
      </motion.div>
    </div>
  );
}

// ── Log Session Modal ───────────────────────────────────────────────────────────

function LogSessionModal({ book, onClose, onLogged }: {
  book: Book; onClose: () => void;
  onLogged: (result: { book: Book; xp_gained: object; book_finished: boolean }) => void;
}) {
  const [pages, setPages] = useState("");
  const [pagesStart, setPagesStart] = useState(book.current_page?.toString() || "");
  const [notes, setNotes] = useState("");
  const [markDone, setMarkDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const today = new Date().toISOString().split("T")[0];

  const handleSubmit = async () => {
    if (!pages || parseInt(pages) <= 0) { setError("Enter pages read"); return; }
    setLoading(true);
    try {
      const startVal = pagesStart ? parseInt(pagesStart) : undefined;
      const pagesVal = parseInt(pages);
      const result = await api.logReadingSession({
        book_id: book.id,
        session_date: today,
        pages_read: pagesVal,
        pages_start: startVal,
        pages_end: startVal ? startVal + pagesVal : undefined,
        notes: notes || undefined,
        mark_finished: markDone,
      }) as { book: Book; xp_gained: object; book_finished: boolean };
      onLogged(result);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to log");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.7)" }}>
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.95, opacity: 0 }}
        className="w-full max-w-md rounded-2xl p-6"
        style={{ background: "#12151c", border: `1px solid ${READING_BORDER}` }}
      >
        <div className="flex items-center gap-3 mb-5">
          <BookCover book={book} width={40} height={56} />
          <div>
            <div className="font-bold" style={{ color: "#f0f0f0" }}>{book.title}</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>{book.author || "Unknown author"}</div>
          </div>
          <button onClick={onClose} className="ml-auto" style={{ color: "#8A8FA8" }}>✕</button>
        </div>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Starting page</label>
              <input
                type="number" value={pagesStart} onChange={(e) => setPagesStart(e.target.value)}
                placeholder={book.current_page?.toString() || "0"}
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#f0f0f0" }}
              />
            </div>
            <div>
              <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Pages read *</label>
              <input
                type="number" value={pages} onChange={(e) => { setPages(e.target.value); setError(""); }}
                placeholder="e.g. 40"
                className="w-full rounded-xl px-3 py-2.5 text-sm outline-none"
                style={{ background: "rgba(255,255,255,0.05)", border: `1px solid ${error ? "rgba(239,68,68,0.5)" : "rgba(255,255,255,0.1)"}`, color: "#f0f0f0" }}
              />
            </div>
          </div>

          <div>
            <label className="text-xs mb-1 block" style={{ color: "#8A8FA8" }}>Notes (optional)</label>
            <textarea
              value={notes} onChange={(e) => setNotes(e.target.value)}
              placeholder="Quotes, reactions, ideas sparked..."
              rows={3}
              className="w-full rounded-xl px-3 py-2.5 text-sm outline-none resize-none"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#f0f0f0" }}
            />
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer">
            <div
              onClick={() => setMarkDone(!markDone)}
              className="w-5 h-5 rounded flex items-center justify-center"
              style={{
                background: markDone ? READING_COLOR : "rgba(255,255,255,0.06)",
                border: `1px solid ${markDone ? READING_COLOR : "rgba(255,255,255,0.15)"}`,
              }}
            >
              {markDone && <span className="text-black text-xs font-bold">✓</span>}
            </div>
            <span className="text-sm" style={{ color: "#f0f0f0" }}>I finished this book</span>
          </label>
        </div>

        {error && <div className="mt-3 text-xs" style={{ color: "#EF4444" }}>{error}</div>}

        <button
          onClick={handleSubmit} disabled={loading}
          className="w-full mt-5 py-3 rounded-xl font-semibold text-sm"
          style={{ background: loading ? "rgba(234,179,8,0.3)" : READING_COLOR, color: "#0a0b0f" }}
        >
          {loading ? "Logging..." : `Log Session (+${20 + parseInt(pages || "0") * 2} XP)`}
        </button>
      </motion.div>
    </div>
  );
}

// ── Book Detail Drawer ──────────────────────────────────────────────────────────

function BookDetailDrawer({ bookId, onClose, onUpdated }: {
  bookId: string; onClose: () => void; onUpdated: (book: Book) => void;
}) {
  const [book, setBook] = useState<Book | null>(null);
  const [showLog, setShowLog] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [savingRating, setSavingRating] = useState(false);

  useEffect(() => {
    api.getBook(bookId).then((b) => {
      const bk = b as Book;
      setBook(bk);
      setRating(bk.rating);
      setNote(bk.user_note || "");
    });
  }, [bookId]);

  const saveRating = async (v: number) => {
    if (!book) return;
    setRating(v);
    setSavingRating(true);
    const updated = await api.updateBook(book.id, { rating: v }) as Book;
    setBook(updated);
    onUpdated(updated);
    setSavingRating(false);
  };

  const saveNote = async () => {
    if (!book) return;
    const updated = await api.updateBook(book.id, { user_note: note }) as Book;
    setBook(updated);
    onUpdated(updated);
  };

  const changeStatus = async (status: string) => {
    if (!book) return;
    const updated = await api.updateBook(book.id, { status }) as Book;
    setBook(updated);
    onUpdated(updated);
  };

  const deleteSession = async (sessionId: string) => {
    if (!book) return;
    await api.deleteReadingSession(sessionId);
    const refreshed = await api.getBook(book.id) as Book;
    setBook(refreshed);
  };

  if (!book) {
    return (
      <div className="fixed inset-y-0 right-0 z-40 w-full max-w-md flex items-center justify-center" style={{ background: "#12151c", borderLeft: `1px solid rgba(255,255,255,0.06)` }}>
        <div style={{ color: "#8A8FA8" }}>Loading...</div>
      </div>
    );
  }

  const pct = progressPct(book);
  const totalPages = book.sessions?.reduce((s, r) => s + r.pages_read, 0) || 0;

  return (
    <>
      <motion.div
        initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 30, stiffness: 300 }}
        className="fixed inset-y-0 right-0 z-40 w-full max-w-md flex flex-col overflow-y-auto"
        style={{ background: "#12151c", borderLeft: `1px solid rgba(255,255,255,0.06)` }}
      >
        {/* Header */}
        <div className="p-6 border-b" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
          <div className="flex gap-4 mb-4">
            <BookCover book={book} width={64} height={90} />
            <div className="flex-1 min-w-0">
              <div className="font-bold text-lg leading-tight mb-1" style={{ color: "#f0f0f0" }}>{book.title}</div>
              <div className="text-sm mb-2" style={{ color: "#8A8FA8" }}>{book.author || "Unknown author"}</div>
              {book.genre && (
                <span className="text-xs px-2 py-0.5 rounded-full" style={{ background: "rgba(234,179,8,0.12)", color: READING_COLOR }}>
                  {book.genre}
                </span>
              )}
            </div>
            <button onClick={onClose} style={{ color: "#8A8FA8", alignSelf: "flex-start" }}>✕</button>
          </div>

          {/* Status badges */}
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(STATUS_LABELS).map(([s, label]) => (
              <button
                key={s}
                onClick={() => changeStatus(s)}
                className="px-2.5 py-1 rounded-lg text-xs font-semibold"
                style={{
                  background: book.status === s ? `${STATUS_COLORS[s]}22` : "rgba(255,255,255,0.05)",
                  color: book.status === s ? STATUS_COLORS[s] : "#8A8FA8",
                  border: `1px solid ${book.status === s ? STATUS_COLORS[s] + "55" : "rgba(255,255,255,0.08)"}`,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Progress */}
        {book.status === "reading" && book.total_pages && (
          <div className="px-6 py-4 border-b" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
            <div className="flex justify-between text-xs mb-2" style={{ color: "#8A8FA8" }}>
              <span>Page {book.current_page || 0} of {book.total_pages}</span>
              <span>{pct}%</span>
            </div>
            <div className="h-2 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
              <div className="h-full rounded-full" style={{ width: `${pct}%`, background: READING_COLOR }} />
            </div>
          </div>
        )}

        {/* Rating + Note (for finished books) */}
        {(book.status === "finished" || book.rating) && (
          <div className="px-6 py-4 border-b" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
            <div className="flex items-center gap-3 mb-3">
              <StarRating value={rating} onChange={saveRating} />
              {savingRating && <span className="text-xs" style={{ color: "#8A8FA8" }}>saving...</span>}
              {rating && <span className="text-sm font-semibold" style={{ color: READING_COLOR }}>{rating}/5</span>}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onBlur={saveNote}
              placeholder="One-line takeaway (optional)..."
              rows={2}
              className="w-full rounded-xl px-3 py-2 text-sm outline-none resize-none"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)", color: "#f0f0f0" }}
            />
          </div>
        )}

        {/* Stats row */}
        <div className="grid grid-cols-3 divide-x px-0 border-b" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
          {[
            { label: "Pages read", value: totalPages.toLocaleString() },
            { label: "Sessions", value: book.sessions?.length || 0 },
            { label: "Started", value: book.started_at ? fmtDate(book.started_at) : "—" },
          ].map(({ label, value }) => (
            <div key={label} className="py-4 text-center">
              <div className="text-lg font-bold" style={{ color: "#f0f0f0" }}>{value}</div>
              <div className="text-xs" style={{ color: "#8A8FA8" }}>{label}</div>
            </div>
          ))}
        </div>

        {/* Log session button */}
        {book.status !== "finished" && book.status !== "dnf" && (
          <div className="px-6 py-4 border-b" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
            <button
              onClick={() => setShowLog(true)}
              className="w-full py-3 rounded-xl font-semibold text-sm"
              style={{ background: READING_DIM, color: READING_COLOR, border: `1px solid ${READING_BORDER}` }}
            >
              + Log Reading Session
            </button>
          </div>
        )}

        {/* Session history */}
        <div className="flex-1 px-6 py-4">
          <div className="text-sm font-semibold mb-3" style={{ color: "#f0f0f0" }}>Session History</div>
          {book.sessions && book.sessions.length > 0 ? (
            <div className="space-y-2">
              {book.sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-start justify-between rounded-xl p-3"
                  style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}
                >
                  <div>
                    <div className="text-sm font-semibold" style={{ color: "#f0f0f0" }}>
                      {s.pages_read} pages
                      {s.pages_start && s.pages_end ? ` (p.${s.pages_start}–${s.pages_end})` : ""}
                    </div>
                    <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
                      {fmtDate(s.session_date)}
                      {s.duration_seconds ? ` · ${Math.round(s.duration_seconds / 60)}min` : ""}
                    </div>
                    {s.notes && (
                      <div className="text-xs mt-1 italic" style={{ color: "#8A8FA8" }}>"{s.notes}"</div>
                    )}
                  </div>
                  <button
                    onClick={() => deleteSession(s.id)}
                    className="text-xs opacity-40 hover:opacity-100 ml-2"
                    style={{ color: "#EF4444" }}
                  >✕</button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-sm text-center py-4" style={{ color: "#8A8FA8" }}>No sessions logged yet</div>
          )}
        </div>
      </motion.div>

      {/* Backdrop */}
      <div className="fixed inset-0 z-30" onClick={onClose} style={{ background: "rgba(0,0,0,0.3)", cursor: "pointer" }} />

      <AnimatePresence>
        {showLog && (
          <LogSessionModal
            book={book}
            onClose={() => setShowLog(false)}
            onLogged={async ({ book: updatedBook }) => {
              setShowLog(false);
              const refreshed = await api.getBook(book.id) as Book;
              setBook(refreshed);
              onUpdated(updatedBook);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}

// ── Library Tab ─────────────────────────────────────────────────────────────────

const STATUS_FILTERS = ["all", "reading", "want", "finished", "paused", "dnf"] as const;

type ViewMode = "bookshelf" | "grid" | "list";

function BookGridCard({ book, onClick, onQuickLog }: { book: Book; onClick: () => void; onQuickLog?: () => void }) {
  const pct = progressPct(book);
  return (
    <motion.div
      whileHover="hover"
      initial="rest"
      variants={{ rest: { y: 0, scale: 1 }, hover: { y: -3, scale: 1.02 } }}
      transition={{ duration: 0.15 }}
      onClick={onClick}
      className="cursor-pointer rounded-xl overflow-hidden"
      style={{ background: "#12151c", border: "1px solid rgba(255,255,255,0.07)" }}
    >
      <div className="relative" style={{ paddingBottom: "150%", width: "100%" }}>
        <div className="absolute inset-0">
          <BookCover book={book} fill className="w-full h-full" />
        </div>
        <div
          className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-xs font-bold"
          style={{
            background: `${STATUS_COLORS[book.status]}cc`,
            color: book.status === "want" ? "#f0f0f0" : "#0a0b0f",
            backdropFilter: "blur(4px)",
          }}
        >
          {STATUS_LABELS[book.status]}
        </div>
        {/* Quick log overlay — only for currently reading books */}
        {book.status === "reading" && onQuickLog && (
          <motion.div
            variants={{ rest: { opacity: 0 }, hover: { opacity: 1 } }}
            transition={{ duration: 0.12 }}
            onClick={(e) => { e.stopPropagation(); onQuickLog(); }}
            className="absolute inset-0 flex items-end justify-center pb-3"
            style={{ background: "linear-gradient(to top, rgba(0,0,0,0.7) 40%, transparent 100%)" }}
          >
            <div style={{
              padding: "5px 12px", borderRadius: 8, fontSize: 11, fontWeight: 700,
              background: READING_COLOR, color: "#0a0b0f",
            }}>
              + Log Pages
            </div>
          </motion.div>
        )}
        {book.status === "reading" && book.total_pages && (
          <div className="absolute bottom-0 left-0 right-0 h-1" style={{ background: "rgba(0,0,0,0.5)" }}>
            <div className="h-full" style={{ width: `${pct}%`, background: READING_COLOR }} />
          </div>
        )}
      </div>
      <div className="p-2">
        <div className="font-semibold text-xs leading-tight truncate" style={{ color: "#f0f0f0" }}>{book.title}</div>
        <div className="text-xs truncate mt-0.5" style={{ color: "#8A8FA8", fontSize: 10 }}>{book.author || "Unknown"}</div>
        {book.status === "finished" && book.rating && (
          <div className="mt-1"><StarRating value={book.rating} readonly /></div>
        )}
      </div>
    </motion.div>
  );
}

function BookListRow({ book, onClick }: { book: Book; onClick: () => void }) {
  return (
    <motion.div
      whileHover={{ x: 2 }}
      onClick={onClick}
      className="flex items-center gap-4 cursor-pointer rounded-xl p-3"
      style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.05)" }}
    >
      <BookCover book={book} width={36} height={52} className="shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="font-semibold text-sm truncate" style={{ color: "#f0f0f0" }}>{book.title}</div>
        <div className="text-xs truncate" style={{ color: "#8A8FA8" }}>
          {book.author || "Unknown"}
          {book.total_pages ? ` · ${book.total_pages}p` : ""}
          {book.genre ? ` · ${book.genre}` : ""}
        </div>
      </div>
      {book.status === "reading" && book.total_pages && (
        <div className="text-xs shrink-0" style={{ color: READING_COLOR }}>
          {progressPct(book)}%
        </div>
      )}
      {book.status === "finished" && book.rating && (
        <StarRating value={book.rating} readonly />
      )}
      <div
        className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full"
        style={{ background: `${STATUS_COLORS[book.status]}18`, color: STATUS_COLORS[book.status] }}
      >
        {STATUS_LABELS[book.status]}
      </div>
    </motion.div>
  );
}

const GENRE_SPINE_COLORS: Record<string, string> = {
  fiction: "#818CF8",
  "sci-fi": "#22D3EE",
  scifi: "#22D3EE",
  fantasy: "#A78BFA",
  mystery: "#F87171",
  thriller: "#FB923C",
  biography: "#34D399",
  history: "#FBBF24",
  science: "#60A5FA",
  philosophy: "#F472B6",
  business: "#2DD4BF",
  romance: "#FB7185",
  horror: "#94A3B8",
  memoir: "#34D399",
  psychology: "#C084FC",
  economics: "#2DD4BF",
};

function spineColor(book: Book): string {
  if (!book.genre) return READING_COLOR;
  const lower = book.genre.toLowerCase();
  for (const [key, color] of Object.entries(GENRE_SPINE_COLORS)) {
    if (lower.includes(key)) return color;
  }
  return READING_COLOR;
}

function BookSpine({ book, height, color }: { book: Book; height: number; color: string }) {
  const [err, setErr] = useState(false);

  if (!book.cover_url || err) {
    // Colored spine with light-edge shading to look like a real book
    return (
      <div style={{
        width: "100%", height,
        background: `linear-gradient(90deg, ${color}88 0%, ${color}44 15%, ${color}30 85%, rgba(0,0,0,0.4) 100%)`,
        borderRadius: "2px 3px 3px 2px",
        display: "flex", alignItems: "center", justifyContent: "center",
        writingMode: "vertical-rl",
        overflow: "hidden",
        position: "relative",
      }}>
        {/* Spine highlight strip */}
        <div style={{
          position: "absolute", top: 0, left: 0, width: 3, height: "100%",
          background: `linear-gradient(180deg, ${color}cc, ${color}55)`,
        }} />
        <span style={{ fontSize: 7.5, color: "rgba(255,255,255,0.9)", fontWeight: 700, letterSpacing: 0.5, padding: "4px 0", textShadow: "0 1px 2px rgba(0,0,0,0.6)" }}>
          {book.title.slice(0, 22)}
        </span>
      </div>
    );
  }

  return (
    <img
      src={book.cover_url}
      alt={book.title}
      onError={() => setErr(true)}
      style={{
        width: "100%", height,
        objectFit: "cover",
        borderRadius: "2px 3px 3px 2px",
        display: "block",
      }}
    />
  );
}

function BookshelfView({ books, onClick }: { books: Book[]; onClick: (b: Book) => void }) {
  const ROW_SIZE = 12;
  const [preview, setPreview] = useState<Book | null>(null);

  // Keyboard nav: Escape closes, arrows browse
  const previewIdx = preview ? books.findIndex((b) => b.id === preview.id) : -1;
  const prevBook = previewIdx > 0 ? books[previewIdx - 1] : null;
  const nextBook = previewIdx < books.length - 1 ? books[previewIdx + 1] : null;

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreview(null);
      if (e.key === "ArrowLeft" && prevBook) setPreview(prevBook);
      if (e.key === "ArrowRight" && nextBook) setPreview(nextBook);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, prevBook, nextBook]);

  const rows: (Book | null)[][] = [];
  for (let i = 0; i < books.length; i += ROW_SIZE) {
    const row = books.slice(i, i + ROW_SIZE) as (Book | null)[];
    while (row.length < ROW_SIZE) row.push(null);
    rows.push(row);
  }

  return (
    <>
      <div style={{
        background: "linear-gradient(160deg, #08050F 0%, #0C0718 100%)",
        borderRadius: 20,
        padding: "20px 16px 16px",
        border: "1px solid rgba(139,92,246,0.2)",
      }}>
        {rows.map((row, ri) => (
          <div key={ri} style={{ marginTop: ri > 0 ? 24 : 0 }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: 3, paddingBottom: 8 }}>
              {row.map((book, bi) => {
                if (!book) return <div key={`ph-${bi}`} style={{ flex: 1, minWidth: 0 }} />;

                const color = spineColor(book);
                const pages = Math.max(80, book.total_pages || 220);
                const h = Math.max(62, Math.min(94, 62 + ((pages - 80) / 620) * 32));
                const dur = 2.6 + (bi % 5) * 0.38;
                const delay = (bi * 0.2 + ri * 0.65) % 3;

                return (
                  <motion.div
                    key={book.id}
                    style={{ flex: 1, minWidth: 0, position: "relative" }}
                    whileHover="hover"
                    initial="rest"
                  >
                    {/* Float */}
                    <motion.div
                      animate={{ y: [0, -4, 0] }}
                      transition={{ duration: dur, repeat: Infinity, ease: "easeInOut", delay }}
                      style={{ position: "relative" }}
                    >
                      {/* Hover scale — grows from shelf toward viewer */}
                      <motion.div
                        variants={{
                          rest: { scale: 1, y: 0, zIndex: 1 },
                          hover: { scale: 3.2, y: -6, zIndex: 30 },
                        }}
                        transition={{ type: "tween", duration: 0.18 }}
                        onClick={() => setPreview(book)}
                        className="cursor-pointer"
                        style={{ transformOrigin: "bottom center", position: "relative" }}
                        title={book.title}
                      >
                        <BookSpine book={book} height={h} color={color} />
                        <div style={{
                          position: "absolute", top: 4, right: 3, width: 5, height: 5,
                          borderRadius: "50%", background: STATUS_COLORS[book.status],
                          boxShadow: `0 0 6px 2px ${STATUS_COLORS[book.status]}aa`,
                        }} />
                      </motion.div>
                    </motion.div>

                    {/* Glow pool */}
                    <motion.div
                      variants={{ rest: { opacity: 0.18, scaleX: 0.6 }, hover: { opacity: 0.7, scaleX: 1.8 } }}
                      transition={{ type: "tween", duration: 0.18 }}
                      style={{
                        position: "absolute", bottom: -10, left: "50%", translateX: "-50%",
                        width: "60%", height: 6, borderRadius: "50%",
                        background: color, filter: "blur(6px)", pointerEvents: "none",
                      }}
                    />
                  </motion.div>
                );
              })}
            </div>

            {/* Glowing shelf rail */}
            <div style={{
              height: 3, borderRadius: 2,
              background: "linear-gradient(90deg, transparent, rgba(139,92,246,0.6) 15%, rgba(210,170,255,0.85) 38%, rgba(234,179,8,0.55) 52%, rgba(210,170,255,0.85) 66%, rgba(139,92,246,0.6) 88%, transparent)",
              boxShadow: "0 0 12px rgba(139,92,246,0.3), 0 0 24px rgba(139,92,246,0.08)",
            }} />
            <div style={{ height: 10, background: "linear-gradient(180deg, rgba(139,92,246,0.06) 0%, transparent 100%)" }} />
          </div>
        ))}
      </div>

      {/* Book lightbox — flies to center on click */}
      <AnimatePresence>
        {preview && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setPreview(null)}
              style={{
                position: "fixed", inset: 0, zIndex: 998,
                background: "rgba(0,0,0,0.75)", backdropFilter: "blur(6px)",
                cursor: "pointer",
              }}
            />

            {/* Centered book card — springs in from bottom (where the shelf is) */}
            <motion.div
              key={preview.id}
              initial={{ scale: 0.3, opacity: 0, y: 120 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.3, opacity: 0, y: 120 }}
              transition={{ type: "spring", damping: 22, stiffness: 280 }}
              style={{
                position: "fixed", top: "50%", left: "50%",
                translateX: "-50%", translateY: "-50%",
                zIndex: 999, width: 280,
                display: "flex", flexDirection: "column", alignItems: "center",
                pointerEvents: "auto",
              }}
            >
              {/* Large cover */}
              <div style={{
                width: 220, height: 330, borderRadius: 8, overflow: "hidden",
                boxShadow: `0 30px 80px rgba(0,0,0,0.8), 0 0 50px ${spineColor(preview)}55`,
              }}>
                <BookCover book={preview} fill />
              </div>

              {/* Info */}
              <div style={{ marginTop: 16, textAlign: "center", width: "100%" }}>
                <div className="font-bold" style={{ color: "#f0f0f0", fontSize: 17, lineHeight: 1.3 }}>
                  {preview.title}
                </div>
                {preview.author && (
                  <div style={{ color: spineColor(preview), fontSize: 13, marginTop: 3, fontWeight: 500 }}>
                    {preview.author}
                  </div>
                )}

                {/* Tags row */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, justifyContent: "center", marginTop: 8 }}>
                  <span style={{
                    fontSize: 11, fontWeight: 600, padding: "2px 9px", borderRadius: 20,
                    background: `${STATUS_COLORS[preview.status]}22`, color: STATUS_COLORS[preview.status],
                    border: `1px solid ${STATUS_COLORS[preview.status]}44`,
                  }}>{STATUS_LABELS[preview.status]}</span>
                  {preview.genre && (
                    <span style={{
                      fontSize: 11, padding: "2px 9px", borderRadius: 20,
                      background: `${spineColor(preview)}18`, color: spineColor(preview),
                      border: `1px solid ${spineColor(preview)}33`,
                    }}>{preview.genre}</span>
                  )}
                  {preview.total_pages && (
                    <span style={{ fontSize: 11, padding: "2px 9px", borderRadius: 20, background: "rgba(255,255,255,0.06)", color: "#8A8FA8" }}>
                      {preview.total_pages}p
                    </span>
                  )}
                </div>

                {/* Progress bar for currently reading */}
                {preview.status === "reading" && preview.current_page && preview.total_pages && (
                  <div style={{ marginTop: 10 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#8A8FA8", marginBottom: 4 }}>
                      <span>p. {preview.current_page}</span>
                      <span>{progressPct(preview)}%</span>
                    </div>
                    <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,0.08)" }}>
                      <div style={{ height: "100%", width: `${progressPct(preview)}%`, background: READING_COLOR, borderRadius: 2 }} />
                    </div>
                  </div>
                )}

                {/* Dates */}
                {(preview.started_at || preview.finished_at) && (
                  <div style={{ fontSize: 11, color: "#8A8FA8", marginTop: 6 }}>
                    {preview.started_at && <span>Started {fmtDate(preview.started_at)}</span>}
                    {preview.finished_at && <span> · Finished {fmtDate(preview.finished_at)}</span>}
                  </div>
                )}

                {preview.rating && (
                  <div style={{ display: "flex", justifyContent: "center", marginTop: 8 }}>
                    <StarRating value={preview.rating} readonly />
                  </div>
                )}

                {/* Navigation + actions */}
                <div style={{ display: "flex", gap: 6, marginTop: 14, justifyContent: "center", flexWrap: "wrap" }}>
                  <button
                    onClick={() => prevBook && setPreview(prevBook)}
                    disabled={!prevBook}
                    style={{
                      padding: "7px 12px", borderRadius: 10, fontSize: 13, fontWeight: 600,
                      background: "rgba(255,255,255,0.06)", color: prevBook ? "#f0f0f0" : "#3a3a3a",
                      border: "1px solid rgba(255,255,255,0.08)", cursor: prevBook ? "pointer" : "default",
                    }}
                    title="Previous book (←)"
                  >←</button>
                  <button
                    onClick={() => setPreview(null)}
                    style={{
                      padding: "7px 14px", borderRadius: 10, fontSize: 12, fontWeight: 600,
                      background: "rgba(255,255,255,0.06)", color: "#8A8FA8",
                      border: "1px solid rgba(255,255,255,0.1)", cursor: "pointer",
                    }}
                  >Close</button>
                  <button
                    onClick={() => { onClick(preview); setPreview(null); }}
                    style={{
                      padding: "7px 14px", borderRadius: 10, fontSize: 12, fontWeight: 600,
                      background: READING_DIM, color: READING_COLOR,
                      border: `1px solid ${READING_BORDER}`, cursor: "pointer",
                    }}
                  >Details →</button>
                  <button
                    onClick={() => nextBook && setPreview(nextBook)}
                    disabled={!nextBook}
                    style={{
                      padding: "7px 12px", borderRadius: 10, fontSize: 13, fontWeight: 600,
                      background: "rgba(255,255,255,0.06)", color: nextBook ? "#f0f0f0" : "#3a3a3a",
                      border: "1px solid rgba(255,255,255,0.08)", cursor: nextBook ? "pointer" : "default",
                    }}
                    title="Next book (→)"
                  >→</button>
                </div>

                {/* Keyboard hint */}
                <div style={{ fontSize: 10, color: "#3a3a50", marginTop: 8 }}>
                  ← → to browse · Esc to close
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

type SortBy = "newest" | "title" | "author" | "rating" | "pages";

function LibraryTab({
  books, onBookAdded, onBookUpdated, onBookClick,
}: {
  books: Book[];
  onBookAdded: (b: Book) => void;
  onBookUpdated: (b: Book) => void;
  onBookClick: (b: Book) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [showAdd, setShowAdd] = useState(false);
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("newest");
  const [logBook, setLogBook] = useState<Book | null>(null);

  let filtered = statusFilter === "all" ? books : books.filter((b) => b.status === statusFilter);
  if (search.trim()) {
    const q = search.toLowerCase();
    filtered = filtered.filter((b) =>
      b.title.toLowerCase().includes(q) || (b.author?.toLowerCase().includes(q) ?? false)
    );
  }
  if (sortBy !== "newest") {
    filtered = [...filtered].sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "author") return (a.author || "").localeCompare(b.author || "");
      if (sortBy === "rating") return (b.rating || 0) - (a.rating || 0);
      if (sortBy === "pages") return (b.total_pages || 0) - (a.total_pages || 0);
      return 0;
    });
  }

  const viewModes: { mode: ViewMode; label: string }[] = [
    { mode: "bookshelf", label: "Shelf" },
    { mode: "grid", label: "Grid" },
    { mode: "list", label: "List" },
  ];

  return (
    <div>
      {/* Row 1: status filters */}
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="flex gap-1.5 flex-wrap">
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold"
              style={{
                background: statusFilter === s ? (s === "all" ? READING_DIM : `${STATUS_COLORS[s]}18`) : "rgba(255,255,255,0.04)",
                color: statusFilter === s ? (s === "all" ? READING_COLOR : STATUS_COLORS[s]) : "#8A8FA8",
                border: `1px solid ${statusFilter === s ? (s === "all" ? READING_BORDER : STATUS_COLORS[s] + "44") : "rgba(255,255,255,0.06)"}`,
              }}
            >
              {s === "all" ? "All" : STATUS_LABELS[s]}
              {" "}<span style={{ opacity: 0.6 }}>{s === "all" ? books.length : books.filter((b) => b.status === s).length}</span>
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-4 py-1.5 rounded-xl text-sm font-semibold"
          style={{ background: READING_COLOR, color: "#0a0b0f" }}
        >
          + Add Book
        </button>
      </div>

      {/* Row 2: search + sort + view toggle */}
      <div className="flex items-center gap-2 mb-5 flex-wrap">
        {/* Search */}
        <div className="relative flex-1" style={{ minWidth: 160, maxWidth: 280 }}>
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: "#8A8FA8" }}>🔍</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search title or author..."
            className="w-full rounded-xl text-sm outline-none"
            style={{
              background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)",
              color: "#f0f0f0", padding: "7px 28px 7px 28px",
            }}
          />
          {search && (
            <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-xs" style={{ color: "#8A8FA8" }}>✕</button>
          )}
        </div>

        {/* Sort */}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortBy)}
          className="rounded-xl text-xs outline-none"
          style={{
            background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.09)",
            color: "#8A8FA8", padding: "7px 10px",
          }}
        >
          <option value="newest">Newest</option>
          <option value="title">Title A–Z</option>
          <option value="author">Author</option>
          <option value="rating">Rating ↓</option>
          <option value="pages">Pages ↓</option>
        </select>

        {/* View toggle */}
        <div className="flex rounded-xl overflow-hidden" style={{ border: "1px solid rgba(255,255,255,0.08)" }}>
          {viewModes.map(({ mode, label }) => (
            <button
              key={mode}
              onClick={() => setViewMode(mode)}
              className="px-3 py-1.5 text-xs font-semibold"
              style={{ background: viewMode === mode ? READING_DIM : "rgba(255,255,255,0.03)", color: viewMode === mode ? READING_COLOR : "#8A8FA8" }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty state */}
      {filtered.length === 0 && (
        <div className="text-center py-16" style={{ color: "#8A8FA8" }}>
          <div className="text-4xl mb-3">📚</div>
          <div>{search ? `No books matching "${search}"` : statusFilter === "all" ? "Your library is empty. Add a book to get started." : `No books with status "${STATUS_LABELS[statusFilter] || statusFilter}".`}</div>
        </div>
      )}

      {/* Views */}
      {viewMode === "bookshelf" && filtered.length > 0 && (
        <BookshelfView books={filtered} onClick={onBookClick} />
      )}
      {viewMode === "grid" && (
        <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
          {filtered.map((b) => (
            <BookGridCard
              key={b.id} book={b}
              onClick={() => onBookClick(b)}
              onQuickLog={b.status === "reading" ? () => setLogBook(b) : undefined}
            />
          ))}
        </div>
      )}
      {viewMode === "list" && (
        <div className="space-y-2">
          {filtered.map((b) => (
            <BookListRow key={b.id} book={b} onClick={() => onBookClick(b)} />
          ))}
        </div>
      )}

      <AnimatePresence>
        {logBook && (
          <LogSessionModal
            book={logBook}
            onClose={() => setLogBook(null)}
            onLogged={async ({ book: updated }) => { setLogBook(null); onBookUpdated(updated); }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAdd && <AddBookModal onClose={() => setShowAdd(false)} onAdded={(b) => { onBookAdded(b); setShowAdd(false); }} />}
      </AnimatePresence>
    </div>
  );
}

// ── Stats Tab ───────────────────────────────────────────────────────────────────

function ActivityCalendar({ calendar }: { calendar: Record<string, number> }) {
  const today = new Date();
  const days: { date: string; pages: number }[] = [];
  for (let i = 364; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const iso = d.toISOString().split("T")[0];
    days.push({ date: iso, pages: calendar[iso] || 0 });
  }

  const maxPages = Math.max(...days.map((d) => d.pages), 1);

  const getColor = (pages: number) => {
    if (pages === 0) return "rgba(255,255,255,0.05)";
    const intensity = Math.min(1, pages / maxPages);
    if (intensity < 0.25) return "rgba(234,179,8,0.25)";
    if (intensity < 0.5) return "rgba(234,179,8,0.45)";
    if (intensity < 0.75) return "rgba(234,179,8,0.7)";
    return READING_COLOR;
  };

  // Group into weeks
  const weeks: typeof days[] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));

  return (
    <div>
      <div className="text-sm font-semibold mb-3" style={{ color: "#f0f0f0" }}>Reading Activity</div>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {weeks.map((week, wi) => (
          <div key={wi} className="flex flex-col gap-1">
            {week.map((day) => (
              <div
                key={day.date}
                title={day.pages ? `${fmtDate(day.date)}: ${day.pages} pages` : fmtDate(day.date)}
                style={{ width: 10, height: 10, borderRadius: 2, background: getColor(day.pages) }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="flex items-center gap-2 mt-2 text-xs" style={{ color: "#8A8FA8" }}>
        <span>Less</span>
        {[0, 0.25, 0.5, 0.75, 1].map((i) => (
          <div key={i} style={{ width: 10, height: 10, borderRadius: 2, background: i === 0 ? "rgba(255,255,255,0.05)" : `rgba(234,179,8,${0.25 + i * 0.75})` }} />
        ))}
        <span>More</span>
      </div>
    </div>
  );
}

function AnnualGoalBar({
  goal, onSetGoal,
}: {
  goal: ReadingStats["annual_goal"];
  onSetGoal: (n: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState("");

  if (!goal) {
    return (
      <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <div className="text-sm font-semibold mb-3" style={{ color: "#f0f0f0" }}>Annual Reading Goal</div>
        {editing ? (
          <div className="flex gap-2">
            <input
              autoFocus type="number" value={input} onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. 24"
              className="flex-1 rounded-xl px-3 py-2 text-sm outline-none"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#f0f0f0" }}
            />
            <button
              onClick={() => { if (input) { onSetGoal(parseInt(input)); setEditing(false); } }}
              className="px-4 py-2 rounded-xl text-sm font-semibold"
              style={{ background: READING_COLOR, color: "#0a0b0f" }}
            >Set</button>
          </div>
        ) : (
          <button onClick={() => setEditing(true)} className="text-sm" style={{ color: READING_COLOR }}>
            + Set a goal for {new Date().getFullYear()}
          </button>
        )}
      </div>
    );
  }

  // Compute pct safely (stats endpoint doesn't include pct, only goal endpoint does)
  const pct = goal.goal_books > 0
    ? Math.min(100, Math.round((goal.finished / goal.goal_books) * 100))
    : 0;
  const done = !!goal.completed_at;

  // Segment bar: up to 30 visible slots. Each slot = ceil(goal_books/30) books.
  const MAX_SLOTS = 30;
  const slots = Math.min(goal.goal_books, MAX_SLOTS);
  const booksPerSlot = goal.goal_books / slots;
  const filledSlots = Math.floor(goal.finished / booksPerSlot);
  const partialFill = (goal.finished % booksPerSlot) / booksPerSlot;

  // Milestone positions (every 25% of goal)
  const milestones = [
    Math.floor(goal.goal_books * 0.25),
    Math.floor(goal.goal_books * 0.5),
    Math.floor(goal.goal_books * 0.75),
    goal.goal_books,
  ];

  return (
    <div
      className="rounded-2xl p-5"
      style={{
        background: done ? "rgba(234,179,8,0.08)" : "rgba(255,255,255,0.03)",
        border: `1px solid ${done ? READING_BORDER : "rgba(255,255,255,0.06)"}`,
      }}
    >
      {/* Header row */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold" style={{ color: "#f0f0f0" }}>
              {new Date().getFullYear()} Reading Quest
            </span>
            {done && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full" style={{ background: READING_DIM, color: READING_COLOR }}>
                COMPLETE ✦
              </span>
            )}
          </div>
          <div className="text-xs mt-0.5" style={{ color: "#8A8FA8" }}>
            {goal.finished} of {goal.goal_books} books{!done && ` · ${goal.goal_books - goal.finished} remaining`}
          </div>
        </div>
        <div className="flex items-end gap-3">
          <div className="text-right">
            <div className="text-3xl font-black" style={{ color: done ? READING_COLOR : "#f0f0f0", lineHeight: 1 }}>
              {pct}<span className="text-lg" style={{ color: "#8A8FA8" }}>%</span>
            </div>
          </div>
          <button onClick={() => setEditing(!editing)} className="text-xs mb-1" style={{ color: "#8A8FA8" }}>edit</button>
        </div>
      </div>

      {editing ? (
        <div className="flex gap-2">
          <input
            autoFocus type="number" value={input || goal.goal_books.toString()} onChange={(e) => setInput(e.target.value)}
            className="flex-1 rounded-xl px-3 py-2 text-sm outline-none"
            style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#f0f0f0" }}
          />
          <button
            onClick={() => { if (input) { onSetGoal(parseInt(input)); setEditing(false); } }}
            className="px-4 py-2 rounded-xl text-sm font-semibold"
            style={{ background: READING_COLOR, color: "#0a0b0f" }}
          >Save</button>
        </div>
      ) : (
        <>
          {/* Milestone labels */}
          <div className="flex justify-between text-xs mb-1 px-0.5" style={{ color: "#8A8FA8" }}>
            <span>0</span>
            {milestones.map((m, i) => (
              <span key={i} style={{ color: goal.finished >= m ? READING_COLOR : "#8A8FA8", fontWeight: goal.finished >= m ? 700 : 400 }}>
                {m}
              </span>
            ))}
          </div>

          {/* Segmented bar */}
          <div className="flex gap-px rounded-lg overflow-hidden" style={{ height: 20 }}>
            {Array.from({ length: slots }).map((_, i) => {
              const filled = i < filledSlots;
              const partial = i === filledSlots && partialFill > 0;
              const isMilestone = milestones.some(m => Math.round(m / booksPerSlot) === i + 1);

              return (
                <div
                  key={i}
                  className="relative flex-1"
                  style={{
                    background: filled
                      ? READING_COLOR
                      : "rgba(255,255,255,0.07)",
                    borderRight: isMilestone ? "2px solid rgba(0,0,0,0.4)" : undefined,
                    boxShadow: filled ? `inset 0 1px 0 rgba(255,255,255,0.2)` : undefined,
                  }}
                >
                  {partial && (
                    <div
                      className="absolute inset-y-0 left-0"
                      style={{ width: `${partialFill * 100}%`, background: `${READING_COLOR}88` }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Animated shimmer on full bar if done */}
          {done && (
            <motion.div
              className="rounded-lg mt-1 h-1"
              animate={{ opacity: [0.4, 1, 0.4] }}
              transition={{ repeat: Infinity, duration: 2 }}
              style={{ background: `linear-gradient(90deg, transparent, ${READING_COLOR}, transparent)` }}
            />
          )}

          {/* Book icons milestone markers */}
          <div className="flex justify-between mt-2 px-0.5">
            {milestones.map((m, i) => (
              <div key={i} className="text-center" style={{ fontSize: 12, opacity: goal.finished >= m ? 1 : 0.3 }}>
                {goal.finished >= m ? "📖" : "○"}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function GenreChart({ breakdown }: { breakdown: Record<string, number> }) {
  const entries = Object.entries(breakdown).sort((a, b) => b[1] - a[1]).slice(0, 8);
  if (entries.length === 0) return null;
  const max = entries[0][1];

  return (
    <div>
      <div className="text-sm font-semibold mb-3" style={{ color: "#f0f0f0" }}>Genres</div>
      <div className="space-y-2">
        {entries.map(([genre, count]) => (
          <div key={genre} className="flex items-center gap-3">
            <div className="text-xs w-28 truncate shrink-0" style={{ color: "#8A8FA8" }}>{genre}</div>
            <div className="flex-1 h-2 rounded-full" style={{ background: "rgba(255,255,255,0.06)" }}>
              <motion.div
                initial={{ width: 0 }} animate={{ width: `${(count / max) * 100}%` }}
                className="h-full rounded-full"
                style={{ background: READING_COLOR }}
              />
            </div>
            <div className="text-xs w-4 text-right shrink-0" style={{ color: "#8A8FA8" }}>{count}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function StatsTab({ stats, onSetGoal }: { stats: ReadingStats | null; onSetGoal: (n: number) => void }) {
  if (!stats) {
    return <div className="text-center py-12" style={{ color: "#8A8FA8" }}>Loading stats...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Top stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="text-3xl font-bold" style={{ color: READING_COLOR }}>{stats.books_finished_this_year}</div>
          <div className="text-sm mt-1" style={{ color: "#8A8FA8" }}>Books finished this year</div>
        </div>
        <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
          <div className="text-3xl font-bold" style={{ color: READING_COLOR }}>{stats.pages_this_week.toLocaleString()}</div>
          <div className="text-sm mt-1" style={{ color: "#8A8FA8" }}>Pages this week</div>
        </div>
      </div>

      {/* Annual goal */}
      <AnnualGoalBar goal={stats.annual_goal} onSetGoal={onSetGoal} />

      {/* Calendar */}
      <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
        <ActivityCalendar calendar={stats.calendar} />
      </div>

      {/* Genre + Authors in a grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {Object.keys(stats.genre_breakdown).length > 0 && (
          <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <GenreChart breakdown={stats.genre_breakdown} />
          </div>
        )}
        {stats.top_authors.length > 0 && (
          <div className="rounded-2xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.06)" }}>
            <div className="text-sm font-semibold mb-3" style={{ color: "#f0f0f0" }}>Top Authors</div>
            <div className="space-y-2">
              {stats.top_authors.map(({ author, count }, i) => (
                <div key={author} className="flex items-center gap-3">
                  <span className="text-xs w-4 font-bold" style={{ color: READING_COLOR }}>#{i + 1}</span>
                  <span className="flex-1 text-sm truncate" style={{ color: "#f0f0f0" }}>{author}</span>
                  <span className="text-xs" style={{ color: "#8A8FA8" }}>{count} {count === 1 ? "book" : "books"}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Librarian Tab ───────────────────────────────────────────────────────────────

const MOODS = [
  { id: "adventurous", label: "Adventurous", emoji: "⚡", desc: "Bold, fast-paced, stakes" },
  { id: "cozy", label: "Cozy", emoji: "☕", desc: "Warm, gentle, curl up" },
  { id: "ambitious", label: "Ambitious", emoji: "🚀", desc: "Grow, learn, think hard" },
  { id: "escapist", label: "Escapist", emoji: "🌌", desc: "Leave reality behind" },
  { id: "curious", label: "Curious", emoji: "🔍", desc: "Surprising ideas" },
] as const;

const QUIZ_QUESTIONS = [
  {
    key: "fiction_nonfiction",
    q: "Fiction or non-fiction right now?",
    options: ["Fiction", "Non-fiction", "Either"],
  },
  {
    key: "intensity",
    q: "Reading to unwind or to think hard?",
    options: ["Unwind", "Think hard", "Somewhere in between"],
  },
  {
    key: "length",
    q: "How much of a commitment?",
    options: ["Something short (<250p)", "Medium (250–400p)", "Big commitment (400p+)"],
  },
  {
    key: "avoid_genres",
    q: "Anything you're sick of right now?",
    options: ["Romance", "Fantasy", "Business/self-help", "Literary fiction", "Nothing — surprise me"],
  },
  {
    key: "wildcard",
    q: "What's the last show or movie you loved?",
    isText: true,
  },
] as const;

function LibrarianRecCard({ rec, onAdd }: { rec: LibrarianRec; onAdd: () => void }) {
  return (
    <div className="flex gap-5 rounded-2xl p-4" style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}>
      {/* Fixed-size cover that never squishes */}
      <div style={{ width: 80, height: 120, flexShrink: 0 }}>
        <BookCover book={rec} width={80} height={120} />
      </div>
      <div className="flex-1 min-w-0 flex flex-col justify-between">
        <div>
          <div className="font-bold text-base mb-0.5 leading-tight" style={{ color: "#f0f0f0" }}>{rec.title}</div>
          <div className="text-sm mb-2 font-medium" style={{ color: READING_COLOR }}>{rec.author}</div>
          <div className="text-sm leading-relaxed" style={{ color: "#8A8FA8" }}>{rec.pitch}</div>
        </div>
        <button
          onClick={onAdd}
          className="mt-3 self-start px-4 py-2 rounded-xl text-xs font-semibold"
          style={{ background: READING_DIM, color: READING_COLOR, border: `1px solid ${READING_BORDER}` }}
        >
          + Want to Read
        </button>
      </div>
    </div>
  );
}

function LibrarianTab({ onBookAdded }: { onBookAdded: (b: Book) => void }) {
  const [mode, setMode] = useState<"history" | "quiz" | "mood" | null>(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<LibrarianResult | null>(null);
  const [quizStep, setQuizStep] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});
  const [wildcardText, setWildcardText] = useState("");
  const [addingTitle, setAddingTitle] = useState<string | null>(null);

  const reset = () => { setMode(null); setResult(null); setQuizStep(0); setQuizAnswers({}); setWildcardText(""); };

  const runHistory = async () => {
    setLoading(true);
    try { setResult(await api.librarianByHistory() as LibrarianResult); }
    finally { setLoading(false); }
  };

  const runMood = async (moodId: string) => {
    setLoading(true);
    try { setResult(await api.librarianByMood(moodId) as LibrarianResult); }
    finally { setLoading(false); }
  };

  const runQuiz = async () => {
    const answers = { ...quizAnswers };
    if (wildcardText) answers.wildcard = wildcardText;
    setLoading(true);
    try { setResult(await api.librarianByQuiz(answers) as LibrarianResult); }
    finally { setLoading(false); }
  };

  const handleAddRec = async (rec: LibrarianRec) => {
    setAddingTitle(rec.title);
    try {
      const book = await api.addBook({
        title: rec.title,
        author: rec.author,
        cover_url: rec.cover_url,
        status: "want",
      }) as Book;
      onBookAdded(book);
    } finally { setAddingTitle(null); }
  };

  // Landing
  if (!mode) {
    return (
      <div className="max-w-xl mx-auto">
        <div className="text-center mb-8">
          <div className="text-4xl mb-3">📖</div>
          <div className="text-xl font-bold mb-2" style={{ color: "#f0f0f0" }}>SAGE's Librarian</div>
          <div className="text-sm" style={{ color: "#8A8FA8" }}>Three ways to find your next book. Pick one.</div>
        </div>
        <div className="grid gap-4">
          {[
            { id: "history" as const, emoji: "🔮", title: "By Your History", desc: "SAGE analyzes what you've read and loved, then makes confident picks." },
            { id: "quiz" as const, emoji: "🎯", title: "The Quiz", desc: "Answer 5 questions. SAGE reads between the lines and recommends." },
            { id: "mood" as const, emoji: "🎭", title: "By Mood", desc: "Pick how you're feeling. Done in 5 seconds." },
          ].map(({ id, emoji, title, desc }) => (
            <button
              key={id}
              onClick={() => { setMode(id); if (id === "history") runHistory(); }}
              className="text-left rounded-2xl p-5"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <div className="text-2xl mb-2">{emoji}</div>
              <div className="font-bold mb-1" style={{ color: "#f0f0f0" }}>{title}</div>
              <div className="text-sm" style={{ color: "#8A8FA8" }}>{desc}</div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // Loading
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4">
        <motion.div
          animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1.5, ease: "linear" }}
          style={{ width: 40, height: 40, borderRadius: "50%", border: `3px solid ${READING_BORDER}`, borderTopColor: READING_COLOR }}
        />
        <div className="text-sm" style={{ color: "#8A8FA8" }}>Consulting the archives...</div>
      </div>
    );
  }

  // Results
  if (result) {
    return (
      <div className="max-w-xl mx-auto">
        <button onClick={reset} className="text-sm mb-4 flex items-center gap-1" style={{ color: "#8A8FA8" }}>
          ← Back
        </button>
        <div className="text-sm italic mb-5 px-1" style={{ color: "#8A8FA8" }}>{result.sage_intro}</div>
        <div className="space-y-4">
          {result.recommendations.map((rec) => (
            <LibrarianRecCard
              key={rec.title}
              rec={rec}
              onAdd={() => handleAddRec(rec)}
            />
          ))}
        </div>
        {addingTitle && (
          <div className="text-center text-xs mt-4" style={{ color: "#8A8FA8" }}>Adding {addingTitle}...</div>
        )}
      </div>
    );
  }

  // Quiz flow
  if (mode === "quiz") {
    const q = QUIZ_QUESTIONS[quizStep];
    const isLast = quizStep === QUIZ_QUESTIONS.length - 1;

    return (
      <div className="max-w-md mx-auto">
        <button onClick={reset} className="text-sm mb-6 flex items-center gap-1" style={{ color: "#8A8FA8" }}>← Back</button>
        <div className="text-xs mb-2" style={{ color: READING_COLOR }}>Question {quizStep + 1} of {QUIZ_QUESTIONS.length}</div>
        <div className="h-1 rounded-full mb-6" style={{ background: "rgba(255,255,255,0.06)" }}>
          <div className="h-full rounded-full" style={{ width: `${((quizStep + 1) / QUIZ_QUESTIONS.length) * 100}%`, background: READING_COLOR }} />
        </div>
        <div className="text-lg font-bold mb-5" style={{ color: "#f0f0f0" }}>{q.q}</div>

        {"options" in q ? (
          <div className="space-y-2">
            {q.options.map((opt) => (
              <button
                key={opt}
                onClick={() => {
                  const newAnswers = { ...quizAnswers, [q.key]: opt };
                  setQuizAnswers(newAnswers);
                  if (isLast) { setQuizAnswers(newAnswers); runQuiz(); }
                  else setQuizStep((s) => s + 1);
                }}
                className="w-full text-left rounded-xl px-5 py-3.5 text-sm font-semibold"
                style={{
                  background: quizAnswers[q.key] === opt ? READING_DIM : "rgba(255,255,255,0.04)",
                  color: quizAnswers[q.key] === opt ? READING_COLOR : "#f0f0f0",
                  border: `1px solid ${quizAnswers[q.key] === opt ? READING_BORDER : "rgba(255,255,255,0.07)"}`,
                }}
              >
                {opt}
              </button>
            ))}
          </div>
        ) : (
          <div>
            <input
              autoFocus
              value={wildcardText}
              onChange={(e) => setWildcardText(e.target.value)}
              placeholder="e.g. Succession, The Bear, Dune..."
              className="w-full rounded-xl px-4 py-3 text-sm outline-none mb-4"
              style={{ background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)", color: "#f0f0f0" }}
              onKeyDown={(e) => { if (e.key === "Enter") runQuiz(); }}
            />
            <button
              onClick={runQuiz}
              disabled={!wildcardText}
              className="w-full py-3 rounded-xl font-semibold text-sm"
              style={{ background: wildcardText ? READING_COLOR : "rgba(234,179,8,0.3)", color: "#0a0b0f" }}
            >
              Get recommendations
            </button>
          </div>
        )}
      </div>
    );
  }

  // Mood flow
  if (mode === "mood") {
    return (
      <div className="max-w-md mx-auto">
        <button onClick={reset} className="text-sm mb-6 flex items-center gap-1" style={{ color: "#8A8FA8" }}>← Back</button>
        <div className="text-lg font-bold mb-5" style={{ color: "#f0f0f0" }}>How are you feeling right now?</div>
        <div className="grid grid-cols-1 gap-3">
          {MOODS.map(({ id, label, emoji, desc }) => (
            <button
              key={id}
              onClick={() => runMood(id)}
              className="flex items-center gap-4 text-left rounded-2xl px-5 py-4"
              style={{ background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.07)" }}
            >
              <span className="text-3xl">{emoji}</span>
              <div>
                <div className="font-bold" style={{ color: "#f0f0f0" }}>{label}</div>
                <div className="text-xs" style={{ color: "#8A8FA8" }}>{desc}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return null;
}

// ── Main Page ───────────────────────────────────────────────────────────────────

export default function ReadingPage() {
  const [tab, setTab] = useState<"library" | "stats" | "librarian">("library");
  const [books, setBooks] = useState<Book[]>([]);
  const [stats, setStats] = useState<ReadingStats | null>(null);
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [loadingBooks, setLoadingBooks] = useState(true);

  const loadBooks = useCallback(async () => {
    setLoadingBooks(true);
    try { setBooks(await api.getBooks() as Book[]); }
    finally { setLoadingBooks(false); }
  }, []);

  const loadStats = useCallback(async () => {
    try { setStats(await api.getReadingStats() as ReadingStats); }
    catch { /* ignore */ }
  }, []);

  useEffect(() => {
    loadBooks();
    loadStats();
  }, [loadBooks, loadStats]);

  const handleBookAdded = (book: Book) => {
    setBooks((prev) => [book, ...prev]);
    loadStats();
  };

  const handleBookUpdated = (book: Book) => {
    setBooks((prev) => prev.map((b) => b.id === book.id ? book : b));
    loadStats();
  };

  const handleSetGoal = async (n: number) => {
    await api.setReadingGoal(new Date().getFullYear(), n);
    loadStats();
  };

  const currentlyReading = books.filter((b) => b.status === "reading");

  return (
    <div className="min-h-screen" style={{ background: "#0a0b0f" }}>
      <div className="max-w-5xl mx-auto px-4 py-8">
        {/* Header — matches fitness/mindfulness pattern */}
        <div className="flex items-center gap-3 mb-4">
          <div
            className="w-10 h-10 flex items-center justify-center rounded-xl text-xl"
            style={{ background: READING_DIM, border: `1px solid ${READING_BORDER}` }}
          >
            📚
          </div>
          <div>
            <div className="font-bold" style={{ color: READING_COLOR }}>Reading</div>
            <div className="text-xs" style={{ color: "#8A8FA8" }}>
              {books.filter((b) => b.status === "finished").length} finished
              {currentlyReading.length > 0 && ` · ${currentlyReading.length} in progress`}
              {` · ${books.length} total`}
            </div>
          </div>
        </div>

        {/* Currently reading pills */}
        {currentlyReading.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {currentlyReading.map((b) => (
              <span
                key={b.id}
                className="text-xs px-2.5 py-1 rounded-full cursor-pointer"
                style={{ background: READING_DIM, color: READING_COLOR, border: `1px solid ${READING_BORDER}` }}
                onClick={() => setSelectedBookId(b.id)}
              >
                📖 {b.title}{b.total_pages && b.current_page ? ` · ${progressPct(b)}%` : ""}
              </span>
            ))}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          <TabButton active={tab === "library"} onClick={() => setTab("library")}>Library</TabButton>
          <TabButton active={tab === "stats"} onClick={() => { setTab("stats"); loadStats(); }}>Stats</TabButton>
          <TabButton active={tab === "librarian"} onClick={() => setTab("librarian")}>Librarian</TabButton>
        </div>

        {/* Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.15 }}
          >
            {tab === "library" && (
              loadingBooks ? (
                <div className="text-center py-12" style={{ color: "#8A8FA8" }}>Loading library...</div>
              ) : (
                <LibraryTab
                  books={books}
                  onBookAdded={handleBookAdded}
                  onBookUpdated={handleBookUpdated}
                  onBookClick={(b) => setSelectedBookId(b.id)}
                />
              )
            )}
            {tab === "stats" && <StatsTab stats={stats} onSetGoal={handleSetGoal} />}
            {tab === "librarian" && <LibrarianTab onBookAdded={handleBookAdded} />}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Book detail drawer */}
      <AnimatePresence>
        {selectedBookId && (
          <BookDetailDrawer
            bookId={selectedBookId}
            onClose={() => setSelectedBookId(null)}
            onUpdated={handleBookUpdated}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
