type AppMode = 'naive' | 'fixed';
type ApiMode = 'ok' | '500' | 'broken_json' | 'bad_structure';

interface Course {
  id: number;
  title: string;
  category: string;
}

interface CoursesApiResponse {
  query: string;
  items: Course[];
}

interface SearchOptions {
  delay?: number;
  apiMode?: ApiMode;
  forceNetworkError?: boolean;
}

interface LogEntry {
  id: number;
  mode: AppMode;
  query: string;
  delay: number;
  sentAt: number;
  receivedAt: number;
  outcome: string;
  decision: string;
  finalView: string;
}

const searchInput = document.getElementById('search-input') as HTMLInputElement;
const delayInput = document.getElementById('delay-input') as HTMLInputElement;
const statusEl = document.getElementById('status') as HTMLDivElement;
const viewMetaEl = document.getElementById('view-meta') as HTMLDivElement;
const resultsEl = document.getElementById('results') as HTMLUListElement;
const logBody = document.getElementById('log-body') as HTMLPreElement;
const summaryEl = document.getElementById('summary') as HTMLDivElement;

let requestCounter = 0;
let latestRequestId = 0;
let activeController: AbortController | null = null;
let currentRenderedQuery: string | null = null;
const t0 = performance.now();

function getMode(): AppMode {
  const checked = document.querySelector<HTMLInputElement>('input[name="mode"]:checked');
  return (checked?.value as AppMode) ?? 'naive';
}

function nowMs(): number {
  return Math.round(performance.now() - t0);
}

function setStatus(text: string): void {
  statusEl.textContent = text;
}

function renderResults(query: string, items: Course[]): void {
  currentRenderedQuery = query;
  viewMetaEl.textContent = `query: ${query}`;
  resultsEl.innerHTML = '';

  if (items.length === 0) {
    setStatus(`empty: ${query}`);
    return;
  }

  setStatus(`found: ${items.length}`);
  for (const item of items) {
    const li = document.createElement('li');
    li.textContent = `${item.title} [${item.category}]`;
    resultsEl.appendChild(li);
  }
}

function renderError(query: string, errorType: string, message: string): void {
  currentRenderedQuery = `ERROR(${query})`;
  viewMetaEl.textContent = `error: ${query}`;
  resultsEl.innerHTML = '';
  setStatus(`${errorType}: ${message}`);
}

function validateStructure(data: unknown): data is CoursesApiResponse {
  if (typeof data !== 'object' || data === null) return false;
  const candidate = data as Record<string, unknown>;
  if (!Array.isArray(candidate.items)) return false;

  return candidate.items.every((item): item is Course => {
    if (typeof item !== 'object' || item === null) return false;
    const c = item as Record<string, unknown>;
    return (
      typeof c.id === 'number' &&
      typeof c.title === 'string' &&
      typeof c.category === 'string'
    );
  });
}

function addLogRow(entry: LogEntry): void {
  const line = [
    `#${entry.id}`,
    entry.mode,
    `${entry.query} (${entry.delay}ms)`,
    entry.sentAt,
    entry.receivedAt,
    entry.outcome,
    entry.decision,
    entry.finalView,
  ].join(', ');
  logBody.textContent = `${line}\n${logBody.textContent ?? ''}`;
}

async function runSearch(query: string, options: SearchOptions = {}): Promise<void> {
  const delay = options.delay ?? (Number(delayInput.value) || 0);
  const apiMode = options.apiMode ?? 'ok';
  const forceNetworkError = options.forceNetworkError ?? false;

  const mode = getMode();
  const reqId = ++requestCounter;
  latestRequestId = reqId;
  const sentAt = nowMs();

  let signal: AbortSignal | undefined;
  if (mode === 'fixed') {
    if (activeController) activeController.abort();
    activeController = new AbortController();
    signal = activeController.signal;
  }

  setStatus(`loading: ${query}`);

  const url = forceNetworkError
    ? 'http://localhost:1/unreachable'
    : `/api/courses?q=${encodeURIComponent(query)}&delay=${delay}&mode=${apiMode}`;

  let outcome = '';
  let errorType: string | null = null;
  let errorMsg = '';
  let data: CoursesApiResponse | null = null;

  try {
    const response = await fetch(url, { signal });
    if (!response.ok) {
      errorType = 'HTTP';
      errorMsg = String(response.status);
      outcome = `HTTP ${response.status}`;
    } else {
      let parsed: unknown;
      try {
        parsed = await response.json();
      } catch {
        errorType = 'JSON';
        errorMsg = 'invalid json';
        outcome = 'Invalid JSON';
      }

      if (!errorType) {
        if (!validateStructure(parsed)) {
          errorType = 'structure';
          errorMsg = 'bad items';
          outcome = 'Bad structure';
        } else {
          data = parsed;
          outcome = `HTTP 200 (${data.items.length})`;
        }
      }
    }
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      addLogRow({
        id: reqId,
        mode,
        query,
        delay,
        sentAt,
        receivedAt: nowMs(),
        outcome: 'AbortError',
        decision: 'ANULOWANO',
        finalView: currentRenderedQuery ?? '-',
      });
      return;
    }
    errorType = 'network';
    errorMsg = err instanceof Error ? err.message : 'fail';
    outcome = 'Network Error';
  }

  const receivedAt = nowMs();

  if (mode === 'fixed' && reqId !== latestRequestId) {
    addLogRow({
      id: reqId,
      mode,
      query,
      delay,
      sentAt,
      receivedAt,
      outcome,
      decision: 'ODRZUCONO',
      finalView: currentRenderedQuery ?? '-',
    });
    return;
  }

  if (errorType) {
    renderError(query, errorType, errorMsg);
  } else if (data) {
    renderResults(query, data.items);
  }

  addLogRow({
    id: reqId,
    mode,
    query,
    delay,
    sentAt,
    receivedAt,
    outcome,
    decision: 'PRZYJETO',
    finalView: currentRenderedQuery ?? '-',
  });
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

searchInput.addEventListener('input', () => {
  void runSearch(searchInput.value);
});

async function runSingleRace(): Promise<boolean> {
  searchInput.value = 'python';
  const p1 = runSearch('python', { delay: 800 });
  await sleep(50);
  searchInput.value = 'javascript';
  const p2 = runSearch('javascript', { delay: 100 });
  await Promise.all([p1, p2]);
  return currentRenderedQuery === 'javascript';
}

document.getElementById('btn-race')?.addEventListener('click', () => {
  void runSingleRace();
});

document.getElementById('btn-race-5x')?.addEventListener('click', async () => {
  let wrongViews = 0;
  for (let i = 1; i <= 5; i++) {
    const isCorrect = await runSingleRace();
    if (!isCorrect) wrongViews++;
    await sleep(150);
  }
  summaryEl.textContent = `5x (${getMode()}): wrong=${wrongViews}/5`;
});

document.getElementById('btn-reverse')?.addEventListener('click', async () => {
  searchInput.value = 'python';
  void runSearch('python', { delay: 100 });
  await sleep(50);
  searchInput.value = 'javascript';
  void runSearch('javascript', { delay: 800 });
});

document.getElementById('btn-stale-err')?.addEventListener('click', async () => {
  searchInput.value = 'python';
  void runSearch('python', { delay: 800, apiMode: '500' });
  await sleep(50);
  searchInput.value = 'javascript';
  void runSearch('javascript', { delay: 100, apiMode: 'ok' });
});

document.getElementById('btn-empty')?.addEventListener('click', () => {
  void runSearch('nieistniejacy_kurs', { delay: 100 });
});
document.getElementById('btn-500')?.addEventListener('click', () => {
  void runSearch('python', { delay: 100, apiMode: '500' });
});
document.getElementById('btn-broken')?.addEventListener('click', () => {
  void runSearch('python', { delay: 100, apiMode: 'broken_json' });
});
document.getElementById('btn-bad-struct')?.addEventListener('click', () => {
  void runSearch('python', { delay: 100, apiMode: 'bad_structure' });
});
document.getElementById('btn-net-err')?.addEventListener('click', () => {
  void runSearch('python', { forceNetworkError: true });
});
document.getElementById('btn-clear-log')?.addEventListener('click', () => {
  logBody.textContent = '';
  summaryEl.textContent = '';
});
