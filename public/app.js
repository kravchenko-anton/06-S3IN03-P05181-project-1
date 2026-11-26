"use strict";
const searchInput = document.getElementById('search-input');
const delayInput = document.getElementById('delay-input');
const statusEl = document.getElementById('status');
const viewMetaEl = document.getElementById('view-meta');
const resultsEl = document.getElementById('results');
const logBody = document.getElementById('log-body');
const summaryEl = document.getElementById('summary');
let requestCounter = 0;
let latestRequestId = 0;
let activeController = null;
let currentRenderedQuery = null;
const t0 = performance.now();
function getMode() {
    const checked = document.querySelector('input[name="mode"]:checked');
    return checked?.value ?? 'naive';
}
function nowMs() {
    return Math.round(performance.now() - t0);
}
function setStatus(text) {
    statusEl.textContent = text;
}
function renderResults(query, items) {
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
function renderError(query, errorType, message) {
    currentRenderedQuery = `ERROR(${query})`;
    viewMetaEl.textContent = `error: ${query}`;
    resultsEl.innerHTML = '';
    setStatus(`${errorType}: ${message}`);
}
function validateStructure(data) {
    if (typeof data !== 'object' || data === null)
        return false;
    const candidate = data;
    if (!Array.isArray(candidate.items))
        return false;
    return candidate.items.every((item) => {
        if (typeof item !== 'object' || item === null)
            return false;
        const c = item;
        return (typeof c.id === 'number' &&
            typeof c.title === 'string' &&
            typeof c.category === 'string');
    });
}
function addLogRow(entry) {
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
async function runSearch(query, options = {}) {
    const delay = options.delay ?? (Number(delayInput.value) || 0);
    const apiMode = options.apiMode ?? 'ok';
    const forceNetworkError = options.forceNetworkError ?? false;
    const mode = getMode();
    const reqId = ++requestCounter;
    latestRequestId = reqId;
    const sentAt = nowMs();
    let signal;
    if (mode === 'fixed') {
        if (activeController)
            activeController.abort();
        activeController = new AbortController();
        signal = activeController.signal;
    }
    setStatus(`loading: ${query}`);
    const url = forceNetworkError
        ? 'http://localhost:1/unreachable'
        : `/api/courses?q=${encodeURIComponent(query)}&delay=${delay}&mode=${apiMode}`;
    let outcome = '';
    let errorType = null;
    let errorMsg = '';
    let data = null;
    try {
        const response = await fetch(url, { signal });
        if (!response.ok) {
            errorType = 'HTTP';
            errorMsg = String(response.status);
            outcome = `HTTP ${response.status}`;
        }
        else {
            let parsed;
            try {
                parsed = await response.json();
            }
            catch {
                errorType = 'JSON';
                errorMsg = 'invalid json';
                outcome = 'Invalid JSON';
            }
            if (!errorType) {
                if (!validateStructure(parsed)) {
                    errorType = 'structure';
                    errorMsg = 'bad items';
                    outcome = 'Bad structure';
                }
                else {
                    data = parsed;
                    outcome = `HTTP 200 (${data.items.length})`;
                }
            }
        }
    }
    catch (err) {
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
    }
    else if (data) {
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
searchInput.addEventListener('input', () => {
    void runSearch(searchInput.value);
});
async function runSingleRace() {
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
        if (!isCorrect)
            wrongViews++;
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
