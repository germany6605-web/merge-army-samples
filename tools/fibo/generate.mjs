#!/usr/bin/env node
// Generate the game's key art with Bria FIBO (structured JSON prompts from prompts.json).
//
// Providers (pick with FIBO_PROVIDER or by which key is set):
//   anymodel – any OpenAI-compatible images gateway that serves FIBO
//              ANYMODEL_BASE_URL (e.g. https://<gateway>/v1), ANYMODEL_API_KEY, ANYMODEL_MODEL (default "bria/fibo")
//   bria     – Bria's own API v2: BRIA_API_TOKEN (BRIA_BASE_URL default https://engine.prod.bria-api.com/v2)
//   fal      – fal.ai: FAL_KEY (FAL_MODEL default "bria/fibo/generate")
//
// Usage: npm run art:fibo -- [--only=splash,icon] [--dry-run]
// Raw results are cached in tools/fibo/.cache; final sizes are produced by tools/art/placeholders.py --fit.
// Field names follow the providers' public docs at the time of writing — check them against your
// provider if a request is rejected (the script prints the full error body).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const cacheDir = path.join(here, '.cache');
const argv = process.argv.slice(2);
const flag = (name) => argv.find((a) => a === `--${name}` || a.startsWith(`--${name}=`));
const only = flag('only')?.split('=')[1]?.split(',').filter(Boolean) ?? null;
const dryRun = !!flag('dry-run');
const env = process.env;
const provider = env.FIBO_PROVIDER || (env.ANYMODEL_API_KEY ? 'anymodel' : env.BRIA_API_TOKEN ? 'bria' : env.FAL_KEY ? 'fal' : '');

const spec = JSON.parse(await fs.readFile(path.join(here, 'prompts.json'), 'utf8'));

function structuredFor(asset) {
  // shared style block + per-asset structured caption
  return { ...asset.structured, style_medium: spec.style.style_medium, artistic_style: spec.style.artistic_style, context: spec.style.context };
}

const SIZES = { '1:1': '1024x1024', '9:16': '1024x1792', '16:9': '1792x1024' };

function request(asset) {
  const structured = structuredFor(asset);
  if (provider === 'anymodel') {
    const base = (env.ANYMODEL_BASE_URL || '').replace(/\/$/, '');
    if (!base) throw new Error('ANYMODEL_BASE_URL is not set');
    return {
      url: `${base}/images/generations`,
      headers: { Authorization: `Bearer ${env.ANYMODEL_API_KEY}`, 'Content-Type': 'application/json' },
      body: {
        model: env.ANYMODEL_MODEL || 'bria/fibo',
        // FIBO is JSON-native: the structured caption is the prompt
        prompt: JSON.stringify(structured),
        size: SIZES[asset.aspect_ratio] ?? '1024x1024',
        n: 1,
        seed: asset.seed,
        response_format: 'b64_json',
      },
    };
  }
  if (provider === 'bria') {
    const base = (env.BRIA_BASE_URL || 'https://engine.prod.bria-api.com/v2').replace(/\/$/, '');
    return {
      url: `${base}/image/generate`,
      headers: { api_token: env.BRIA_API_TOKEN, 'Content-Type': 'application/json' },
      body: { structured_prompt: JSON.stringify(structured), aspect_ratio: asset.aspect_ratio, seed: asset.seed, sync: true },
    };
  }
  if (provider === 'fal') {
    return {
      url: `https://fal.run/${env.FAL_MODEL || 'bria/fibo/generate'}`,
      headers: { Authorization: `Key ${env.FAL_KEY}`, 'Content-Type': 'application/json' },
      body: { prompt: asset.prompt, structured_prompt: structured, aspect_ratio: asset.aspect_ratio, seed: asset.seed },
    };
  }
  throw new Error('No FIBO provider configured: set ANYMODEL_API_KEY + ANYMODEL_BASE_URL, BRIA_API_TOKEN or FAL_KEY');
}

/** Find an image in any provider response: base64 fields first, then image URLs. */
function findImage(obj, depth = 0) {
  if (!obj || depth > 6) return null;
  if (typeof obj === 'string') {
    if (/^https?:\/\//.test(obj) && /(png|jpe?g|webp)(\?|$)|\/files\/|image/i.test(obj)) return { url: obj };
    if (obj.startsWith('data:image/')) return { b64: obj.split(',')[1] };
    return null;
  }
  if (Array.isArray(obj)) {
    for (const v of obj) {
      const r = findImage(v, depth + 1);
      if (r) return r;
    }
    return null;
  }
  for (const k of ['b64_json', 'base64', 'image_base64']) if (typeof obj[k] === 'string' && obj[k].length > 100) return { b64: obj[k] };
  for (const k of ['url', 'image_url', 'result_url', 'image']) {
    const r = findImage(obj[k], depth + 1);
    if (r) return r;
  }
  for (const v of Object.values(obj)) {
    const r = findImage(v, depth + 1);
    if (r) return r;
  }
  return null;
}

async function poll(statusUrl, headers) {
  for (let i = 0; i < 120; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const res = await fetch(statusUrl, { headers });
    const json = await res.json().catch(() => ({}));
    const status = String(json.status ?? json.state ?? '').toUpperCase();
    if (status.includes('FAIL') || status.includes('ERROR')) throw new Error('generation failed: ' + JSON.stringify(json).slice(0, 500));
    const img = findImage(json.result ?? json.output ?? json);
    if (img && (!status || status.includes('COMPLETE') || status.includes('SUCCE') || status === 'OK')) return img;
  }
  throw new Error('timed out waiting for ' + statusUrl);
}

async function generate(asset) {
  const req = request(asset);
  if (dryRun) {
    console.log(`\n# ${asset.id} → POST ${req.url}\n${JSON.stringify(req.body, null, 2)}`);
    return;
  }
  console.log(`→ ${asset.id} (${provider}, ${asset.aspect_ratio})`);
  const res = await fetch(req.url, { method: 'POST', headers: req.headers, body: JSON.stringify(req.body) });
  const text = await res.text();
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${text.slice(0, 800)}`);
  const json = JSON.parse(text);
  let img = findImage(json);
  const statusUrl = json.status_url ?? json.urls?.get;
  if (!img && statusUrl) img = await poll(statusUrl, req.headers);
  if (!img) throw new Error('no image in response: ' + text.slice(0, 800));
  const buf = img.b64 ? Buffer.from(img.b64, 'base64') : Buffer.from(await (await fetch(img.url)).arrayBuffer());
  await fs.mkdir(cacheDir, { recursive: true });
  const raw = path.join(cacheDir, `${asset.id}.png`);
  await fs.writeFile(raw, buf);
  for (const out of asset.outputs) {
    const args = [path.join(root, 'tools/art/placeholders.py'), '--fit', raw, path.join(root, out.path), out.size];
    if (out.title) args.push('--title');
    execFileSync('python3', args, { stdio: 'inherit' });
    console.log(`   ✓ ${out.path} (${out.size})`);
  }
}

const list = spec.assets.filter((a) => !only || only.includes(a.id));
let failed = 0;
for (const asset of list) {
  try {
    await generate(asset);
  } catch (e) {
    failed++;
    console.error(`✗ ${asset.id}: ${e.message}`);
  }
}
if (failed) process.exitCode = 1;
