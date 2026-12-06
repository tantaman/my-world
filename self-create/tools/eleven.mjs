/**
 * The bit of ElevenLabs the film tools share: the key (from the environment or
 * .env, which git ignores; ELEVEN_LABS, or ELVEN_LABS as the Tick tools spell
 * it) and a POST that says plainly what went wrong.
 */
import { dirname, join, resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SELF = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NAMES = ['ELEVEN_LABS', 'ELVEN_LABS'];

export function apiKey() {
  const find = () => NAMES.map((n) => process.env[n]).find(Boolean);
  if (!find() && existsSync(join(SELF, '.env'))) process.loadEnvFile(join(SELF, '.env'));
  const key = find();
  if (!key) throw new Error(`no ElevenLabs key: set ${NAMES.join(' or ')} in .env`);
  return key;
}

/** POSTs JSON; returns parsed JSON, or the bytes if `bytes`. */
export async function post(path, body, { bytes = false } = {}) {
  const r = await fetch(`https://api.elevenlabs.io${path}`, {
    method: 'POST',
    headers: { 'xi-api-key': apiKey(), 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status} on ${path}: ${(await r.text()).slice(0, 500)}`);
  return bytes ? Buffer.from(await r.arrayBuffer()) : r.json();
}
