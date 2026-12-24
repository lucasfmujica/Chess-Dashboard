import type {
  Game,
  PlayerInfo,
  Repertoire,
  AnnotatedGame,
  RepertoireLine,
  RepertoireMove,
  ScoutingTarget,
  Tournament,
  ModelGame,
} from '../types/chess';
import type { GameAnalysis } from '../engine/analyzeGame';
import type { MinedBlunder, BlunderDrill } from '../types/blunders';
import type {
  DiagnosticPattern,
  DiagnosticRequest,
  DiagnosticsStatus,
  PositionDiagnostic,
  PositionTrap,
} from '../types/diagnostics';
import type { MinedEndgame, EndgameDrill } from '../types/endgames';
import type { NormAttempt, NormThresholds } from '../types/norms';
import type {
  TrainingSession,
  TrainingAttempt,
  Book,
  Concept,
  Homework,
} from '../types/training';

/**
 * Every request carries the HttpOnly session cookie set by `login`. There is
 * no key in the client: the credential lives in the cookie and on the server.
 */
const apiFetch = async <T>(path: string, options: RequestInit = {}): Promise<T> => {
  const res = await fetch(`/api${path}`, {
    ...options,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${options.method ?? 'GET'} ${path} failed: ${res.status} ${body}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
};

// Auth

/** True when the browser holds a valid session cookie. Network errors count as no. */
export const checkAuth = async (): Promise<boolean> => {
  try {
    const res = await fetch('/api/auth', { credentials: 'include' });
    return res.ok;
  } catch {
    return false;
  }
};

const postAuth = (body: { email: string } | { code: string } | { password: string }) =>
  fetch('/api/auth', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

export type LoginResult = 'ok' | 'wrong' | 'limited';

/** Exchanges a one-time code or the password for a session cookie. */
export const login = async (credential: { code: string } | { password: string }): Promise<LoginResult> => {
  const res = await postAuth(credential);
  if (res.status === 401) return 'wrong';
  if (res.status === 429) return 'limited';
  if (!res.ok) throw new Error(`POST /auth failed: ${res.status}`);
  return 'ok';
};

/** Asks for a login code by email. `unconfigured` means the server only takes the password. */
export const requestLoginCode = async (email: string): Promise<'sent' | 'limited' | 'unconfigured'> => {
  const res = await postAuth({ email });
  if (res.status === 503) return 'unconfigured';
  if (res.status === 429) return 'limited';
  if (!res.ok) throw new Error(`POST /auth failed: ${res.status}`);
  return 'sent';
};

export const logout = async (): Promise<void> => {
  await fetch('/api/auth', { method: 'DELETE', credentials: 'include' });
};

// Games

/** Minutes since midnight for a `Game.time` value. Handles both 24h ("14:05") and
 * Lichess's locale-formatted 12h ("02:05 PM") strings; unparseable/missing times sort first. */
const timeToMinutes = (time?: string): number => {
  const match = time?.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
};

/** Sort key combining a game's played date and time of day. Games are stored with
 * `created_at` as the insert timestamp, which does NOT reflect play order once games
 * are bulk-imported (e.g. a Lichess sync) — chronological features (ELO progression,
 * streaks) need this real order instead. */
const gameSortKey = (game: Game): number => {
  if (!game.date) return 0;
  // slice(0, 10) rather than trusting the field: when a full timestamp slipped
  // through here, `${date}T00:00:00Z` parsed to Invalid Date and every game got
  // a NaN key, which leaves Array.sort's order untouched — so all 442 online
  // games silently stayed in database order instead of play order.
  const day = game.date.slice(0, 10);
  return new Date(`${day}T00:00:00Z`).getTime() + timeToMinutes(game.time) * 60_000;
};

export const fetchGames = () =>
  apiFetch<Game[]>('/games').then(games => [...games].sort((a, b) => gameSortKey(a) - gameSortKey(b)));
export const postGames = (games: Game[]) =>
  apiFetch<{ inserted: number }>('/games', { method: 'POST', body: JSON.stringify(games) });
export const patchGamePgn = (id: string, pgn: string | undefined) =>
  apiFetch<Game>(`/games?id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ pgn: pgn ?? null }),
  });
export const deleteGamesBySource = (source: string) =>
  apiFetch<{ deleted: number }>(`/games?source=${encodeURIComponent(source)}`, { method: 'DELETE' });

// Profile
export const fetchProfile = async (): Promise<PlayerInfo | null> => {
  const res = await fetch('/api/profile', { credentials: 'include' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`GET /profile failed: ${res.status}`);
  return res.json() as Promise<PlayerInfo>;
};
export const putProfile = (profile: PlayerInfo) =>
  apiFetch<PlayerInfo>('/profile', { method: 'PUT', body: JSON.stringify(profile) });
/** Pull the current standard rating from the FIDE profile page. */
export const refreshProfileFromFide = () =>
  apiFetch<{ updated: boolean; profile?: PlayerInfo }>('/profile', { method: 'POST' });

// Repertoire
export const fetchRepertoire = () => apiFetch<Repertoire>('/repertoire');
export const putRepertoire = (repertoire: Repertoire) =>
  apiFetch<Repertoire>('/repertoire', { method: 'PUT', body: JSON.stringify(repertoire) });

// Opening heroes
export const fetchOpeningHeroes = () => apiFetch<Record<string, string[]>>('/opening-heroes');
export const putOpeningHeroes = (heroes: Record<string, string[]>) =>
  apiFetch<Record<string, string[]>>('/opening-heroes', { method: 'PUT', body: JSON.stringify(heroes) });

// Tournament -> city overrides (Geography tab)
export const fetchTournamentLocations = () => apiFetch<Record<string, string>>('/tournament-locations');
export const putTournamentLocations = (locations: Record<string, string>) =>
  apiFetch<Record<string, string>>('/tournament-locations', { method: 'PUT', body: JSON.stringify(locations) });

// Analysis cache
export interface AnalysisEntry {
  pgnHash: string;
  analysis: GameAnalysis;
}
export const fetchAnalyses = () => apiFetch<AnalysisEntry[]>('/analyses');
export const postAnalysis = (pgnHash: string, analysis: GameAnalysis) =>
  apiFetch<{ ok: true }>('/analyses', { method: 'POST', body: JSON.stringify({ pgnHash, analysis }) });

// Annotated games
export const fetchAnnotations = () => apiFetch<AnnotatedGame[]>('/annotations');
export const postAnnotation = (annotation: Partial<AnnotatedGame>) =>
  apiFetch<AnnotatedGame>('/annotations', { method: 'POST', body: JSON.stringify(annotation) });
export const putAnnotation = (id: string, annotation: Partial<AnnotatedGame>) =>
  apiFetch<AnnotatedGame>(`/annotations?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(annotation),
  });
export const deleteAnnotation = (id: string) =>
  apiFetch<{ ok: true }>(`/annotations?id=${encodeURIComponent(id)}`, { method: 'DELETE' });

// Repertoire prep lines (tournament study)
export const fetchRepertoireLines = () => apiFetch<RepertoireLine[]>('/repertoire-lines');
export const postRepertoireLine = (line: Partial<RepertoireLine>) =>
  apiFetch<RepertoireLine>('/repertoire-lines', { method: 'POST', body: JSON.stringify(line) });
/**
 * NOTE: this PUT is a *full replace* — every column is set from the body, so
 * a partial patch nulls plan/goldenRule/notes. Always spread the whole line.
 * `reviewCountInc` is the exception: it's a server-side delta.
 */
export type RepertoireLineWrite = Partial<RepertoireLine> & { reviewCountInc?: number };
export const putRepertoireLine = (id: string, line: RepertoireLineWrite) =>
  apiFetch<RepertoireLine>(`/repertoire-lines?id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(line),
  });
export const deleteRepertoireLine = (id: string) =>
  apiFetch<{ ok: true }>(`/repertoire-lines?id=${encodeURIComponent(id)}`, { method: 'DELETE' });

// Blunder drills (mined from the player's own analyzed games) and scouting
// targets (Opponent Prep) share one Vercel function (`api/prep.ts`, dispatched
// by `?resource=`) to stay under the Hobby-plan serverless function limit.
export const fetchBlunderDrills = () => apiFetch<BlunderDrill[]>('/prep?resource=blunder-drills');
export const postBlunderDrills = (drills: MinedBlunder[]) =>
  apiFetch<{ inserted: number }>('/prep?resource=blunder-drills', { method: 'POST', body: JSON.stringify(drills) });
export interface BlunderDrillPatch {
  confidence?: number;
  lastReviewed?: number;
  archived?: boolean;
  /**
   * Counter deltas, applied server-side. Prefer these over absolute totals:
   * two screens can drill the same item, and a total computed from a stale
   * local copy silently overwrites the other's increment.
   */
  reviewCountInc?: number;
  solvedCountInc?: number;
  /** @deprecated Absolute totals — kept for compatibility, prefer the *Inc fields. */
  reviewCount?: number;
  solvedCount?: number;
}
export const putBlunderDrill = (id: string, patch: BlunderDrillPatch) =>
  apiFetch<BlunderDrill>(`/prep?resource=blunder-drills&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
/**
 * Diagnóstico de posiciones (Stockfish vs Maia-1900).
 *
 * El análisis corre en scripts/position_diagnostics.py, en la máquina local:
 * necesita los binarios de los motores y minutos de CPU por partida, así que no
 * puede correr en Vercel. Desde acá solo se leen resultados y se encolan pedidos.
 */
export const fetchPositionDiagnostics = (gameId: string) =>
  apiFetch<PositionDiagnostic[]>(
    `/prep?resource=position-diagnostics&gameId=${encodeURIComponent(gameId)}`
  );
/** Todo el corpus, ordenado por pérdida. Para la vista que cruza partidas. */
export const fetchAllPositionDiagnostics = (limit = 200) =>
  apiFetch<PositionDiagnostic[]>(`/prep?resource=position-diagnostics&all=1&limit=${limit}`);
/** Trampas encontradas en las posiciones del rival, por tamaño de la caída. */
export const fetchPositionTraps = (limit = 200) =>
  apiFetch<PositionTrap[]>(`/prep?resource=diagnostic-aggregates&limit=${limit}`);
/** Temas de estudio: divergencias agrupadas por mecanismo. */
export const fetchDiagnosticPatterns = () =>
  apiFetch<DiagnosticPattern[]>('/prep?resource=diagnostic-aggregates&kind=patterns');
export const fetchDiagnosticsStatus = () =>
  apiFetch<DiagnosticsStatus>('/prep?resource=position-diagnostics');
export const requestPositionDiagnostics = (gameId: string, force = false) =>
  apiFetch<DiagnosticRequest>('/prep?resource=position-diagnostics', {
    method: 'POST',
    body: JSON.stringify({ gameId, force }),
  });
/** Una evaluación que el modelo pidió, ya normalizada por el servidor. */
export interface ChatToolCall {
  id: string;
  /** Cuál herramienta pidió: evaluar una línea o sacar una pieza. */
  tool: string;
  moves: string[];
  depth?: number;
  /** Casilla de la pieza a sacar, solo en la ablación. */
  square?: string;
  /** Búsqueda, solo en la herramienta de conceptos. */
  query?: string;
}

/** Un concepto de la biblioteca de Lucas, con su fuente. */
export interface ConceptHit {
  name: string;
  category?: string;
  summary?: string;
  book?: string;
  chapter?: string;
}

export const searchConcepts = (q: string) =>
  apiFetch<ConceptHit[]>(
    `/prep?resource=diagnostic-aggregates&kind=concepts&q=${encodeURIComponent(q)}`
  );

export type ChatTurn =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text?: string; toolCalls?: ChatToolCall[] }
  | { role: 'tool'; results: { id: string; output: string; isError?: boolean }[] };

/**
 * Una vuelta del chat sobre una posición. El endpoint es un proxy sin estado:
 * el historial lo sostiene el cliente, porque el bucle de herramientas corre
 * acá — el motor que contesta es el Stockfish del navegador.
 *
 * El protocolo es neutral: el servidor traduce al formato del proveedor que
 * tenga configurado, así que acá no hay nada que cambiar si se cambia de modelo.
 *
 * Con `final` el servidor le cierra las herramientas al proveedor: en la última
 * vuelta el modelo no puede pedir más mediciones ni queriendo, así que la
 * respuesta sale. Pedírselo por texto no alcanzaba — las pedía igual.
 */
export const askDiagnosticChat = (turns: ChatTurn[], final = false) =>
  apiFetch<{ text: string; toolCalls: ChatToolCall[]; provider: string }>(
    '/prep?resource=diagnostic-chat',
    { method: 'POST', body: JSON.stringify({ turns, final }) }
  );

/** Una candidata real del motor, tal como la valida api/_explainCandidates.ts. */
export interface ExplainCandidatePayload {
  uci: string;
  san: string;
  pvSan: string;
  /** Etiqueta en palabras («Ventaja clara»); nunca una cifra de Stockfish. */
  qualitative: string;
}

/** Una línea por candidata, a pedido. Gasta cupo del chat diario: nunca se llama solo. */
export const explainCandidateMoves = (payload: {
  fen: string;
  side: 'W' | 'B';
  candidates: ExplainCandidatePayload[];
}) =>
  apiFetch<{ explanations: Record<string, string>; provider: string }>(
    '/prep?resource=explain-candidates',
    { method: 'POST', body: JSON.stringify(payload) }
  );

export const cancelPositionDiagnostics = (gameId: string) =>
  apiFetch<{ ok: true }>(
    `/prep?resource=position-diagnostics&gameId=${encodeURIComponent(gameId)}`,
    { method: 'DELETE' }
  );

export const deleteBlunderDrill = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=blunder-drills&id=${encodeURIComponent(id)}`, { method: 'DELETE' });

// Scouting targets (Opponent Prep)
export const fetchScoutingTargets = () => apiFetch<ScoutingTarget[]>('/prep?resource=scouting-targets');
export const postScoutingTarget = (target: Partial<ScoutingTarget>) =>
  apiFetch<ScoutingTarget>('/prep?resource=scouting-targets', { method: 'POST', body: JSON.stringify(target) });
export const putScoutingTarget = (id: string, target: Partial<ScoutingTarget>) =>
  apiFetch<ScoutingTarget>(`/prep?resource=scouting-targets&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(target),
  });
export const deleteScoutingTarget = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=scouting-targets&id=${encodeURIComponent(id)}`, { method: 'DELETE' });

// Endgame drills (mined from the player's own games — no analysis required)
export const fetchEndgameDrills = () => apiFetch<EndgameDrill[]>('/prep?resource=endgame-drills');
export const postEndgameDrills = (drills: MinedEndgame[]) =>
  apiFetch<{ inserted: number }>('/prep?resource=endgame-drills', { method: 'POST', body: JSON.stringify(drills) });
export interface EndgameDrillPatch {
  confidence?: number;
  lastReviewed?: number;
  archived?: boolean;
  /** See BlunderDrillPatch — server-side counter deltas. */
  reviewCountInc?: number;
  solvedCountInc?: number;
  /** @deprecated Absolute totals — kept for compatibility, prefer the *Inc fields. */
  reviewCount?: number;
  solvedCount?: number;
}
export const putEndgameDrill = (id: string, patch: EndgameDrillPatch) =>
  apiFetch<EndgameDrill>(`/prep?resource=endgame-drills&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
export const deleteEndgameDrill = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=endgame-drills&id=${encodeURIComponent(id)}`, { method: 'DELETE' });

// Norm Tracker (FIDE-title norm attempts, tracked against editable thresholds)
export const fetchNormAttempts = () => apiFetch<NormAttempt[]>('/prep?resource=norm-attempts');
export const postNormAttempt = (attempt: Partial<NormAttempt>) =>
  apiFetch<NormAttempt>('/prep?resource=norm-attempts', { method: 'POST', body: JSON.stringify(attempt) });
export const putNormAttempt = (id: string, attempt: Partial<NormAttempt>) =>
  apiFetch<NormAttempt>(`/prep?resource=norm-attempts&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(attempt),
  });
export const deleteNormAttempt = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=norm-attempts&id=${encodeURIComponent(id)}`, { method: 'DELETE' });
export const fetchNormThresholds = () => apiFetch<NormThresholds>('/prep?resource=norm-thresholds');
export const putNormThresholds = (thresholds: NormThresholds) =>
  apiFetch<NormThresholds>('/prep?resource=norm-thresholds', { method: 'PUT', body: JSON.stringify(thresholds) });

// Training log: what was actually trained, and why exercises were missed.
export const fetchTrainingSessions = (from?: string) =>
  apiFetch<TrainingSession[]>(
    `/prep?resource=training-sessions${from ? `&from=${encodeURIComponent(from)}` : ''}`
  );
export const postTrainingSession = (session: Partial<TrainingSession>) =>
  apiFetch<TrainingSession>('/prep?resource=training-sessions', {
    method: 'POST',
    body: JSON.stringify(session),
  });
export const putTrainingSession = (id: string, session: Partial<TrainingSession>) =>
  apiFetch<TrainingSession>(`/prep?resource=training-sessions&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(session),
  });
export const deleteTrainingSession = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=training-sessions&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const fetchTrainingAttempts = (from?: string) =>
  apiFetch<TrainingAttempt[]>(
    `/prep?resource=training-attempts${from ? `&from=${encodeURIComponent(from)}` : ''}`
  );
/** Bulk-only: the daily queue flushes a whole session's attempts at once. */
export const postTrainingAttempts = (attempts: Partial<TrainingAttempt>[]) =>
  apiFetch<{ inserted: number }>('/prep?resource=training-attempts', {
    method: 'POST',
    body: JSON.stringify(attempts),
  });

// Books and concepts (the study inventory)
export const fetchBooks = () => apiFetch<Book[]>('/prep?resource=books');
/** Accepts one book or many, so a whole library can be pasted in at once. */
export const postBooks = (books: Partial<Book>[]) =>
  apiFetch<Book[]>('/prep?resource=books', { method: 'POST', body: JSON.stringify(books) });
export const putBook = (id: string, book: Partial<Book>) =>
  apiFetch<Book>(`/prep?resource=books&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(book),
  });
export const deleteBook = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=books&id=${encodeURIComponent(id)}`, { method: 'DELETE' });

export const fetchConcepts = () => apiFetch<Concept[]>('/prep?resource=concepts');
export const postConcept = (concept: Partial<Concept>) =>
  apiFetch<Concept>('/prep?resource=concepts', { method: 'POST', body: JSON.stringify(concept) });
/**
 * Writes exactly the fields present in `concept` — anything omitted is left
 * alone, anything sent as null or [] is cleared. `reviewCountInc` is applied
 * on top in SQL rather than replacing the counter.
 */
export const putConcept = (
  id: string,
  concept: Partial<Concept> & { reviewCountInc?: number }
) =>
  apiFetch<Concept>(`/prep?resource=concepts&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(concept),
  });
export const deleteConcept = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=concepts&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

// Lichess masters explorer, proxied server-side because the endpoint needs an
// OAuth token that must not ship in the bundle (api/explorer.ts).

/** One master game as the explorer reports it at a position. */
export interface ExplorerTopGame {
  uci: string;
  id: string;
  winner: 'white' | 'black' | null;
  white: { name: string; rating: number };
  black: { name: string; rating: number };
  year?: number;
  month?: string;
}

interface ExplorerResponse {
  white: number;
  draws: number;
  black: number;
  topGames?: ExplorerTopGame[];
}

/**
 * The strongest master games that reached `fen`.
 *
 * `MovesExplorer` asks the same endpoint with `topGames=0` because it only
 * wants the move statistics. Here the games are the point: they are both the
 * model games worth storing and the evidence for who the hero of a line is.
 */
export const fetchExplorerTopGames = async (
  fen: string,
  count = 15
): Promise<ExplorerTopGame[]> => {
  const res = await fetch(
    `/api/explorer?fen=${encodeURIComponent(fen)}&moves=0&topGames=${count}`,
    { credentials: 'include' }
  );
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(
      res.status === 503
        ? 'El servidor no tiene LICHESS_TOKEN configurado.'
        : `El explorador respondió ${res.status}. ${body}`.trim()
    );
  }
  const json = (await res.json()) as ExplorerResponse;
  return json.topGames ?? [];
};

/** One master game's PGN. Same host and token, so it also goes through the proxy. */
export const fetchMasterGamePgn = async (gameId: string): Promise<string> => {
  const res = await fetch(`/api/explorer?gameId=${encodeURIComponent(gameId)}`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`No se pudo traer el PGN de ${gameId}: ${res.status}`);
  }
  return res.text();
};

// Repertoire moves — the per-move explosion of the study PGN. Read-only from
// the app: rows come from scripts/import-repertoire-moves.mts.
export const fetchRepertoireMoves = () =>
  apiFetch<RepertoireMove[]>('/prep?resource=repertoire-moves');

/**
 * Records a review outcome. PATCH, not PUT: only these three fields travel, so
 * a review can never blank out the move's own content the way the full-replace
 * PUT on /repertoire-lines can.
 */
export const patchRepertoireMove = (
  id: string,
  patch: { confidence?: number; lastReviewed?: number; reviewCountInc?: number }
) =>
  apiFetch<RepertoireMove>(`/prep?resource=repertoire-moves&id=${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });

// Homework assigned in coaching sessions
export const fetchHomework = () => apiFetch<Homework[]>('/prep?resource=homework');
/** Accepts one or many, so an importer can push a whole session at once. */
export const postHomework = (items: Partial<Homework>[]) =>
  apiFetch<Homework[]>('/prep?resource=homework', {
    method: 'POST',
    body: JSON.stringify(items),
  });
export const putHomework = (id: string, item: Partial<Homework>) =>
  apiFetch<Homework>(`/prep?resource=homework&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(item),
  });
export const deleteHomework = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=homework&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

// Tournament metadata (official numbers + whether the event moves the ELO curve)
export const fetchTournaments = () => apiFetch<Tournament[]>('/prep?resource=tournaments');
/** Upserts on name, so re-importing an edition corrects it instead of failing. */
export const postTournament = (t: Partial<Tournament>) =>
  apiFetch<Tournament>('/prep?resource=tournaments', { method: 'POST', body: JSON.stringify(t) });
export const putTournament = (id: string, t: Partial<Tournament>) =>
  apiFetch<Tournament>(`/prep?resource=tournaments&id=${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(t),
  });
export const deleteTournament = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=tournaments&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

// Start list of an upcoming tournament, crossed against opponents already
// played. Read-only: the server proposes scouting targets, it never inserts
// them, because it is parsing someone else's HTML.
export interface StartListEntry {
  rank?: number;
  title?: string;
  name: string;
  rating?: number;
  federation?: string;
}
export interface StartListMatch {
  entry: StartListEntry;
  /** How this opponent's name is spelled in your own games. */
  playedAs: string;
  games: number;
  score: number;
}
export interface StartListResult {
  entries: StartListEntry[];
  matches: StartListMatch[];
  /** Set when the page parsed but held no recognisable start list. */
  warning?: string;
}
export const fetchChessResultsStartList = (url: string) =>
  apiFetch<StartListResult>(`/prep?resource=chess-results&url=${encodeURIComponent(url)}`);

/** One round of a played tournament, from the player's chess-results card. */
export interface PlayerCardRound {
  round: number;
  opponent: string;
  opponentTitle?: string;
  /** 0 for an unrated opponent, never undefined. */
  opponentElo: number;
  opponentPoints?: number;
  color: 'W' | 'B' | null;
  result: 'W' | 'D' | 'L' | null;
  /** An unplayed round — bye or not paired. There is no game behind it. */
  bye: boolean;
  byePoints?: number;
  /** Set when the event published this game's moves. */
  pgnId?: string;
  /** Absolute viewer URL, resolved server-side against the card's own origin. */
  pgnUrl?: string;
}
export interface PlayerCard {
  name?: string;
  fideId?: string;
  startingRank?: number;
  eloBefore?: number;
  performanceRating?: number;
  /**
   * As chess-results computes it — an unrated event (team rapid) still
   * publishes a figure. Whether it moves the curve is the tournament's
   * `affectsElo`, which is a per-event decision, not this number.
   */
  eloChange?: number;
  points?: number;
  place?: number;
  rounds: PlayerCardRound[];
}
export interface PlayerCardResult {
  card: PlayerCard;
  /**
   * Whether the rounds add up to the card's own official points. False means
   * the page parsed only partly — do not store it without a look.
   */
  reconciles: boolean;
  warning?: string;
}
export const fetchChessResultsCard = (url: string) =>
  apiFetch<PlayerCardResult>(`/prep?resource=chess-results-card&url=${encodeURIComponent(url)}`);

export interface GamePgnResult {
  /** Absent when the page held no moves. */
  pgn?: string;
  game?: {
    white: string;
    whiteElo?: number;
    black: string;
    blackElo?: number;
    event?: string;
    date?: string;
    result?: string;
  };
  warning?: string;
}
/** Reads one game's moves off the viewer page a player card round links to. */
export const fetchChessResultsPgn = (url: string) =>
  apiFetch<GamePgnResult>(`/prep?resource=chess-results-pgn&url=${encodeURIComponent(url)}`);

// Model games for the opening heroes
export const fetchModelGames = () => apiFetch<ModelGame[]>('/prep?resource=model-games');
export const postModelGame = (g: Partial<ModelGame>) =>
  apiFetch<ModelGame>('/prep?resource=model-games', { method: 'POST', body: JSON.stringify(g) });
export const deleteModelGame = (id: string) =>
  apiFetch<{ ok: true }>(`/prep?resource=model-games&id=${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

/**
 * Bulk-write the results of matching games against repertoire lines.
 * One request instead of ~460, since matching runs over the whole game list.
 */
export const patchGameRepertoireMatches = (
  matches: { id: string; repertoireLineId: string | null; bookExitPly: number | null }[]
) => apiFetch<{ updated: number }>('/games', { method: 'PATCH', body: JSON.stringify(matches) });

// One-time migration
export interface MigratePayload {
  games?: Game[];
  mainRepertoire?: Repertoire;
  openingHeroes?: Record<string, string[]>;
  annotatedGames?: Partial<AnnotatedGame>[];
  playerInfo?: PlayerInfo;
}
export const postMigrate = (payload: MigratePayload) =>
  apiFetch<{ migrated: boolean }>('/migrate', { method: 'POST', body: JSON.stringify(payload) });
