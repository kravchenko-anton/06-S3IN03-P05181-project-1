import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

interface Course {
  id: number;
  title: string;
  category: string;
}

const PORT = 3000;

const COURSES: Course[] = [
  { id: 1, title: 'Python Basics', category: 'python' },
  { id: 2, title: 'Python for Data Science', category: 'python' },
  { id: 3, title: 'JavaScript Fundamentals', category: 'javascript' },
  { id: 4, title: 'Modern JavaScript & Async', category: 'javascript' },
  { id: 5, title: 'Computer Networks', category: 'networks' },
  { id: 6, title: 'Operating Systems', category: 'systems' },
];

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

  if (url.pathname === '/api/courses') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const delay = Math.max(0, Number(url.searchParams.get('delay') ?? 0));
    const mode = url.searchParams.get('mode') ?? 'ok';

    let aborted = false;
    req.on('close', () => {
      if (!res.writableEnded) {
        aborted = true;
        console.log(`[SERVER] Client aborted request: q="${q}" (delay=${delay}ms)`);
      }
    });

    setTimeout(() => {
      if (aborted) return;

      res.setHeader('Cache-Control', 'no-store');

      if (mode === '500') {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Internal Server Error' }));
        return;
      }

      if (mode === 'broken_json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{ "items": [ { "id": 1, "title": "Broken...');
        return;
      }

      if (mode === 'bad_structure') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ query: q, courses: 'not-an-array' }));
        return;
      }

      const items = COURSES.filter(
        (c) => c.title.toLowerCase().includes(q) || c.category.includes(q)
      );

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ query: q, items }));
    }, delay);
    return;
  }

  const publicDir = path.join(__dirname, '..', 'public');
  const filePath = path.join(publicDir, url.pathname === '/' ? 'index.html' : url.pathname);
  const ext = path.extname(filePath);

  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'text/plain' });
    res.end(content);
  });
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
