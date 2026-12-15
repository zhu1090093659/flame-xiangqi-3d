import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(rootDir, 'node_modules', 'fairy-stockfish-nnue.wasm');
const destDir = join(rootDir, 'public', 'engine', 'fairy-stockfish');
const files = ['stockfish.js', 'stockfish.wasm', 'stockfish.worker.js'];

if (!existsSync(srcDir)) {
  console.warn('[sync-wasm-engine] fairy-stockfish-nnue.wasm not installed yet; skipping copy.');
  process.exit(0);
}

mkdirSync(destDir, { recursive: true });

let copied = 0;
for (const file of files) {
  const from = join(srcDir, file);
  const to = join(destDir, file);
  if (!existsSync(from)) continue;
  let needsCopy = !existsSync(to);
  if (!needsCopy) {
    const srcStat = statSync(from);
    const dstStat = statSync(to);
    needsCopy = srcStat.size !== dstStat.size || srcStat.mtimeMs > dstStat.mtimeMs;
  }
  if (needsCopy) {
    copyFileSync(from, to);
    copied++;
  }
}

if (copied > 0) {
  console.log(`[sync-wasm-engine] synced ${copied} Fairy-Stockfish WASM file(s) to public/engine/fairy-stockfish/`);
}
