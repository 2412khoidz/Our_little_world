import dns from 'node:dns';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const CLOUDFLARED_RELEASES_BASE = 'https://github.com/cloudflare/cloudflared/releases/latest/download';

export function resolveCloudflaredAsset(
  platform = process.platform,
  arch = process.arch,
) {
  if (platform === 'win32') {
    const assetName = arch === 'ia32' ? 'cloudflared-windows-386.exe' : 'cloudflared-windows-amd64.exe';
    return {
      filename: 'cloudflared.exe',
      assetName,
      downloadUrl: `${CLOUDFLARED_RELEASES_BASE}/${assetName}`,
    };
  }
  if (platform === 'darwin') {
    const assetName = arch === 'arm64' ? 'cloudflared-darwin-arm64.tgz' : 'cloudflared-darwin-amd64.tgz';
    return {
      filename: 'cloudflared',
      assetName,
      downloadUrl: `${CLOUDFLARED_RELEASES_BASE}/${assetName}`,
    };
  }
  if (platform === 'linux') {
    const map = {
      x64: 'cloudflared-linux-amd64',
      arm64: 'cloudflared-linux-arm64',
      arm: 'cloudflared-linux-arm',
    };
    const assetName = map[arch];
    if (!assetName) return null;
    return {
      filename: 'cloudflared',
      assetName,
      downloadUrl: `${CLOUDFLARED_RELEASES_BASE}/${assetName}`,
    };
  }
  return null;
}

export function getDefaultBinDir() {
  if (process.env.OLW_BIN_DIR?.trim()) {
    return path.resolve(process.env.OLW_BIN_DIR.trim());
  }
  return path.resolve(process.cwd(), '.olw-bin');
}

function getFallbackBinDir() {
  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    return path.join(localAppData, 'olw-bin');
  }
  return path.join(os.homedir(), '.local', 'share', 'olw-bin');
}

function findGitMainRepoRoot(cwd = process.cwd()) {
  try {
    const dotGit = path.join(cwd, '.git');
    if (!fs.existsSync(dotGit) || !fs.statSync(dotGit).isFile()) return null;
    const content = fs.readFileSync(dotGit, 'utf8');
    const match = /^gitdir:\s*(.+)$/im.exec(content);
    if (!match?.[1]) return null;
    const gitDir = path.resolve(cwd, match[1].trim());
    if (path.basename(path.dirname(gitDir)) === 'worktrees') {
      const commonGitDir = path.resolve(gitDir, '..', '..');
      if (path.basename(commonGitDir) === '.git') {
        return path.dirname(commonGitDir);
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function findInstalledCloudflared(binDir = getDefaultBinDir()) {
  const asset = resolveCloudflaredAsset();
  const exeName = asset?.filename ?? (process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared');
  const fallbackBinPath = path.join(getFallbackBinDir(), exeName);

  const candidates = [];
  if (process.env.OLW_CLOUDFLARED_PATH?.trim()) {
    candidates.push(path.resolve(process.env.OLW_CLOUDFLARED_PATH.trim()));
  }
  candidates.push(path.join(binDir, exeName));
  candidates.push(fallbackBinPath);
  const mainRepoRoot = findGitMainRepoRoot();
  if (mainRepoRoot) {
    candidates.push(path.join(mainRepoRoot, '.olw-bin', exeName));
  }
  candidates.push(path.resolve(process.cwd(), '..', 'Our_little_world', '.olw-bin', exeName));

  if (process.platform === 'win32') {
    const pf = process.env['ProgramFiles'] || 'C:\\Program Files';
    const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    candidates.push(path.join(pf, 'cloudflared', 'cloudflared.exe'));
    candidates.push(path.join(pf86, 'cloudflared', 'cloudflared.exe'));
    const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
    candidates.push(path.join(localAppData, 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'));
  } else {
    candidates.push('/opt/homebrew/bin/cloudflared', '/usr/local/bin/cloudflared', '/usr/bin/cloudflared');
  }

  for (const cand of candidates) {
    try {
      if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
        if (cand !== fallbackBinPath && !fs.existsSync(fallbackBinPath)) {
          try {
            fs.mkdirSync(path.dirname(fallbackBinPath), { recursive: true });
            fs.copyFileSync(cand, fallbackBinPath);
          } catch {
            /* best-effort cache */
          }
        }
        return cand;
      }
    } catch {
      /* continue */
    }
  }

  try {
    const locator = process.platform === 'win32' ? 'where.exe' : 'which';
    const { stdout } = await execFileAsync(locator, ['cloudflared'], { timeout: 3000 });
    const first = String(stdout)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    /* not on PATH */
  }

  return null;
}

export async function ensureCloudflaredBinary(options = {}) {
  const binDir = options.binDir ?? getDefaultBinDir();
  const existing = await findInstalledCloudflared(binDir);
  if (existing) return existing;

  const asset = resolveCloudflaredAsset();
  if (!asset) {
    throw new Error(`Chưa hỗ trợ tự tải cloudflared trên ${process.platform}/${process.arch}.`);
  }
  if (asset.assetName.endsWith('.tgz')) {
    throw new Error('Trên macOS vui lòng cài cloudflared bằng `brew install cloudflared`.');
  }

  let targetDir = binDir;
  try {
    fs.mkdirSync(targetDir, { recursive: true });
  } catch {
    targetDir = getFallbackBinDir();
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const finalPath = path.join(targetDir, asset.filename);
  const tmpPath = `${finalPath}.tmp-${process.pid}-${Date.now()}`;
  options.onStatus?.('Đang tải Cloudflare Tunnel client lần đầu...');

  const response = await fetch(asset.downloadUrl, {
    redirect: 'follow',
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok || !response.body) {
    throw new Error(`Không tải được cloudflared (HTTP ${response.status}).`);
  }
  const buf = Buffer.from(await response.arrayBuffer());
  fs.writeFileSync(tmpPath, buf);
  if (process.platform !== 'win32') {
    fs.chmodSync(tmpPath, 0o755);
  }
  fs.renameSync(tmpPath, finalPath);
  return finalPath;
}

export async function probeTunnel(publicOrigin, probePath, { signal, timeoutMs = 2_500 } = {}) {
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const res = await fetch(new URL(probePath, publicOrigin), {
      redirect: 'error',
      cache: 'no-store',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (res.status !== 200) {
      await res.body?.cancel();
      return false;
    }
    return (await res.text()) === 'ok';
  } catch {
    return false;
  }
}

export async function waitForTunnelReadiness(publicOrigin, probePath, { timeoutMs = 20_000, signal } = {}) {
  const deadline = Date.now() + timeoutMs;
  try {
    while (!signal?.aborted && Date.now() < deadline) {
      if (await probeTunnel(publicOrigin, probePath, { signal, timeoutMs: Math.max(1, Math.min(2_500, deadline - Date.now())) })) {
        return true;
      }
      await delay(450, undefined, { signal });
    }
  } catch (err) {
    if (err?.name !== 'AbortError') throw err;
  }
  return false;
}
