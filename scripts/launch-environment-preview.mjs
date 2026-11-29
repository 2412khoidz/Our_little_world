import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url));
const port = process.env.OLW_ENV_PREVIEW_PORT || '5178';
if (!/^\d{4,5}$/.test(port) || Number(port) > 65535) throw new Error('OLW_ENV_PREVIEW_PORT không hợp lệ.');
const env = {
  ...process.env,
  OLW_DEV_LAN_PHYSICAL_INVENTORY: '0',
  VITE_OLW_PHYSICAL_INVENTORY: '0',
  OLW_DEV_LAN_STATE_FILE: '.dev-lan-state-env-preview.json',
  VITE_SUPABASE_URL: '',
};
console.log(`Playtest ENV → http://127.0.0.1:${port}/?extended-world=1&env-preview=1`);
const server = spawn(process.execPath, [vite, '--host', '127.0.0.1', '--port', port, '--strictPort'], {
  cwd: root,
  stdio: 'inherit',
  env,
});
server.on('error', (error) => { console.error(error); process.exitCode = 1; });
server.on('exit', (code) => { process.exitCode = code ?? 1; });
