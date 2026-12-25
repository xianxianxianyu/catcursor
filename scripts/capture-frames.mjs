import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const distDir = resolve(repoRoot, 'apps/web/dist');

const outDir =
  process.argv[2] ||
  '/home/moyu/.config/orca/agy-sessions/526e65684ea29e5125a464c508abadf4/brain/0f2b8bd7-292a-4683-a89e-634eaa260b04/scratch/catcursor-frames';

mkdirSync(outDir, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

const server = createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0] || '/';
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  const fullPath = join(distDir, rel);
  try {
    const st = statSync(fullPath);
    if (!st.isFile()) throw new Error('Not a file');
    const data = readFileSync(fullPath);
    res.writeHead(200, { 'Content-Type': MIME[extname(fullPath)] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
const addr = server.address();
const port = typeof addr === 'object' && addr ? addr.port : 15199;
const baseUrl = `http://127.0.0.1:${port}`;

function findChrome() {
  for (const bin of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      const p = execFileSync('which', [bin], { encoding: 'utf8' }).trim();
      if (p) return p;
    } catch {
      // try next
    }
  }
  throw new Error('No headless Chrome/Chromium binary found on PATH');
}

const chromeBin = findChrome();

const shots = [
  {
    name: 'all-pets-hero.png',
    url: `${baseUrl}/?capture=hero`,
    width: 1440,
    height: 620,
  },
  {
    name: 'walk-and-turn-frames.png',
    url: `${baseUrl}/?capture=walk`,
    width: 1460,
    height: 740,
  },
  {
    name: 'click-and-states-frames.png',
    url: `${baseUrl}/?capture=click`,
    width: 1460,
    height: 580,
  },
  {
    name: 'playground-live-light.png',
    url: `${baseUrl}/?theme=light`,
    width: 1440,
    height: 980,
  },
  {
    name: 'playground-live-dark.png',
    url: `${baseUrl}/?theme=dark`,
    width: 1440,
    height: 980,
  },
];

try {
  for (const shot of shots) {
    const outPath = join(outDir, shot.name);
    await execFileAsync(
      chromeBin,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--no-proxy-server',
        '--hide-scrollbars',
        '--force-device-scale-factor=2',
        `--window-size=${shot.width},${shot.height}`,
        '--virtual-time-budget=2200',
        `--screenshot=${outPath}`,
        shot.url,
      ],
      { timeout: 30000 },
    );
    const sz = statSync(outPath).size;
    console.log(`Captured ${outPath} (${Math.round(sz / 1024)} KB)`);
  }
} finally {
  server.close();
}
