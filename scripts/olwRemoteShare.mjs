import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { spawn } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { ensureCloudflaredBinary, probeTunnel, waitForTunnelReadiness } from './olwTunnelBinary.mjs';

const upstreamAgent = new http.Agent({ keepAlive: true, maxSockets: 64 });
const REMOTE_DIST_DIR = path.resolve('.olw-remote-dist');
const REMOTE_META_PATH = path.join(REMOTE_DIST_DIR, '.bundle-meta.json');
const PUBLIC_DIR = path.resolve('public');
const staticGzipCache = new Map();
let remoteBuildInFlight = null;

function currentRemoteBundleEnvSig() {
  return JSON.stringify({
    physVite: process.env.VITE_OLW_PHYSICAL_INVENTORY ?? '',
    physLan: process.env.OLW_DEV_LAN_PHYSICAL_INVENTORY ?? '',
    privArt: process.env.VITE_OLW_PRIVATE_ART ?? '',
    extWorld: process.env.VITE_OLW_EXTENDED_WORLD ?? '',
    donorEcon: process.env.VITE_OLW_DONOR_ECONOMY ?? '',
  });
}

function isRemoteBundleFresh() {
  const indexHtmlPath = path.join(REMOTE_DIST_DIR, 'index.html');
  if (!fs.existsSync(indexHtmlPath) || !fs.existsSync(REMOTE_META_PATH)) return false;
  try {
    const meta = JSON.parse(fs.readFileSync(REMOTE_META_PATH, 'utf8'));
    if (meta?.envSig !== currentRemoteBundleEnvSig()) return false;
    const builtMtime = fs.statSync(indexHtmlPath).mtimeMs;
    const srcMtime = Math.max(
      latestMtimeMs(path.resolve('src')),
      fs.existsSync(path.resolve('index.html')) ? fs.statSync(path.resolve('index.html')).mtimeMs : 0,
      fs.existsSync(path.resolve('vite.config.ts')) ? fs.statSync(path.resolve('vite.config.ts')).mtimeMs : 0,
    );
    return builtMtime >= srcMtime;
  } catch {
    return false;
  }
}

const STATIC_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.glb': 'model/gltf-binary',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function latestMtimeMs(dirPath) {
  let latest = 0;
  let entries;
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const sub = latestMtimeMs(full);
      if (sub > latest) latest = sub;
    } else if (entry.isFile()) {
      try {
        const m = fs.statSync(full).mtimeMs;
        if (m > latest) latest = m;
      } catch {
        /* ignore */
      }
    }
  }
  return latest;
}

export async function ensureRemoteCoupleBundle(forceRebuild = false) {
  const indexHtmlPath = path.join(REMOTE_DIST_DIR, 'index.html');
  if (!forceRebuild && isRemoteBundleFresh()) {
    return true;
  }
  if (remoteBuildInFlight) {
    return remoteBuildInFlight;
  }
  const envSig = currentRemoteBundleEnvSig();
  remoteBuildInFlight = (async () => {
    try {
      const { build } = await import('vite');
      await build({ mode: 'remote-couple', logLevel: 'warn' });
      if (fs.existsSync(indexHtmlPath)) {
        fs.writeFileSync(
          REMOTE_META_PATH,
          JSON.stringify({ envSig, builtAtMs: Date.now() }),
          'utf8',
        );
      }
      staticGzipCache.clear();
      return fs.existsSync(indexHtmlPath);
    } catch (err) {
      console.warn('[OLW remote-share] Không build được bundle nhanh cho điện thoại, fallback về dev stream:', err);
      return false;
    } finally {
      remoteBuildInFlight = null;
    }
  })();
  return remoteBuildInFlight;
}

function resolveStaticFile(pathname) {
  if (!isRemoteBundleFresh()) return null;
  const indexHtmlPath = path.join(REMOTE_DIST_DIR, 'index.html');

  let decoded = '/';
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (decoded === '/' || decoded === '/index.html') {
    return { absPath: indexHtmlPath, cacheControl: 'no-cache' };
  }

  const rel = decoded.replace(/^\/+/, '');
  if (!rel || rel.startsWith('api/') || rel.startsWith('__')) return null;

  const distCandidate = path.resolve(REMOTE_DIST_DIR, rel);
  if (
    distCandidate.startsWith(REMOTE_DIST_DIR + path.sep) &&
    fs.existsSync(distCandidate) &&
    fs.statSync(distCandidate).isFile()
  ) {
    const isHashedAsset = rel.startsWith('assets/');
    return {
      absPath: distCandidate,
      cacheControl: isHashedAsset ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
    };
  }

  const publicCandidate = path.resolve(PUBLIC_DIR, rel);
  if (
    publicCandidate.startsWith(PUBLIC_DIR + path.sep) &&
    fs.existsSync(publicCandidate) &&
    fs.statSync(publicCandidate).isFile()
  ) {
    return {
      absPath: publicCandidate,
      cacheControl: 'public, max-age=86400',
    };
  }

  return null;
}

function tryServeRemoteStatic(req, res, parsed) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const hit = resolveStaticFile(parsed.pathname);
  if (!hit) return false;

  const { absPath, cacheControl } = hit;
  let stat;
  try {
    stat = fs.statSync(absPath);
  } catch {
    return false;
  }
  const ext = path.extname(absPath).toLowerCase();
  const ctype = STATIC_MIME[ext] ?? 'application/octet-stream';
  res.setHeader('Content-Type', ctype);
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('Accept-Ranges', 'bytes');

  const rangeHeader = String(req.headers.range ?? '');
  if (rangeHeader.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(stat.size - 1, Number(match[2])) : stat.size - 1;
      if (Number.isFinite(start) && Number.isFinite(end) && start <= end && start < stat.size) {
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
        res.setHeader('Content-Length', String(end - start + 1));
        if (req.method === 'HEAD') {
          res.end();
          return true;
        }
        fs.createReadStream(absPath, { start, end }).pipe(res);
        return true;
      }
    }
  }

  const compressible =
    stat.size >= 512 &&
    /\.(?:html|js|mjs|css|json|svg|txt|md|webmanifest)$/i.test(ext);
  const acceptsGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip');
  if (compressible && acceptsGzip) {
    const cacheKey = `${absPath}:${stat.mtimeMs}`;
    let gz = staticGzipCache.get(cacheKey);
    if (!gz) {
      if (staticGzipCache.size > 200) staticGzipCache.clear();
      gz = gzipSync(fs.readFileSync(absPath), { level: 5 });
      staticGzipCache.set(cacheKey, gz);
    }
    res.statusCode = 200;
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Content-Length', String(gz.length));
    res.end(req.method === 'HEAD' ? undefined : gz);
    return true;
  }

  res.statusCode = 200;
  res.setHeader('Content-Length', String(stat.size));
  if (req.method === 'HEAD') {
    res.end();
    return true;
  }
  fs.createReadStream(absPath).pipe(res);
  return true;
}

const COOKIE_NAME = 'olw_remote_share';
const DEFAULT_TTL_MS = 12 * 60 * 60 * 1000;
const GLOBAL_KEY = '__OLW_REMOTE_SHARE_STATE__';

function getGlobalState() {
  if (!globalThis[GLOBAL_KEY]) {
    globalThis[GLOBAL_KEY] = { session: null };
  }
  return globalThis[GLOBAL_KEY];
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a ?? ''), 'utf8');
  const bb = Buffer.from(String(b ?? ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function signCookie(sessionId, secret) {
  const sig = crypto.createHmac('sha256', secret).update(sessionId).digest('base64url');
  return `${sessionId}.${sig}`;
}

function verifyCookie(rawHeader, sessionId, secret) {
  if (!rawHeader) return false;
  const parts = String(rawHeader).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== COOKIE_NAME) continue;
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    const dot = val.lastIndexOf('.');
    if (dot <= 0) continue;
    const cid = val.slice(0, dot);
    if (!timingSafeEqualStr(cid, sessionId)) continue;
    const expected = signCookie(sessionId, secret);
    if (timingSafeEqualStr(val, expected)) return true;
  }
  return false;
}

function isHttpsRequest(req, session = null) {
  const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (String(req.headers['x-forwarded-ssl'] ?? '').trim().toLowerCase() === 'on') return true;
  const cfVisitor = String(req.headers['cf-visitor'] ?? '');
  if (cfVisitor.includes('"https"')) return true;
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
    .split(':')[0]
    .trim()
    .toLowerCase();
  if (host.endsWith('.trycloudflare.com') || host.endsWith('.lhr.life')) return true;
  if (session?.tunnelOrigin) {
    try {
      if (host === new URL(session.tunnelOrigin).hostname.toLowerCase()) return true;
    } catch {
      /* ignore */
    }
  }
  return false;
}

export function extractTunnelOrigin(text) {
  const raw = String(text ?? '');
  const cfMatch = raw.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if (cfMatch) {
    return { origin: cfMatch[0], provider: 'cloudflared' };
  }
  const lhrMatch = raw.match(/https:\/\/[a-z0-9.-]+\.lhr\.life/i);
  if (lhrMatch) {
    return { origin: lhrMatch[0], provider: 'localhost.run' };
  }
  return null;
}

export function rankLanAddresses(interfaces = os.networkInterfaces()) {
  const out = [];
  for (const [name, addrs] of Object.entries(interfaces || {})) {
    if (!addrs) continue;
    const lower = name.toLowerCase();
    const isVirtual =
      lower.includes('vethernet') ||
      lower.includes('wsl') ||
      lower.includes('hyper-v') ||
      lower.includes('docker') ||
      lower.includes('vmware') ||
      lower.includes('virtualbox') ||
      lower.includes('tailscale') ||
      lower.includes('loopback');
    for (const info of addrs) {
      if (info.family !== 'IPv4' || info.internal) continue;
      if (info.address.startsWith('169.254.')) continue;
      if (info.address.startsWith('127.')) continue;
      const isPrivateLan =
        info.address.startsWith('192.168.') ||
        info.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(info.address);
      if (!isPrivateLan) continue;
      let score = isVirtual ? 10 : 100;
      if (info.address.startsWith('192.168.')) score += 20;
      if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan')) score += 15;
      if (lower.includes('ethernet')) score += 10;
      out.push({ interfaceName: name, address: info.address, score, recommended: false });
    }
  }
  out.sort((a, b) => b.score - a.score);
  if (out[0]) out[0].recommended = true;
  return out;
}

function renderAuthRequiredHtml() {
  return `<!doctype html>
<html lang="vi">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Our Little World</title></head>
<body style="font-family:system-ui,sans-serif;background:#241a20;color:#fff6ea;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
  <div style="max-width:400px;background:#32242d;padding:24px;border-radius:16px;border:1px solid #d494a7;">
    <h2 style="margin:0 0 8px;">Phiên chia sẻ riêng tư</h2>
    <p style="margin:0;line-height:1.5;color:#efd8df;">Vui lòng mở đúng đường link riêng tư vừa được gửi để vào thế giới của hai bạn nhé.</p>
  </div>
</body>
</html>`;
}

export async function defaultTunnelSpawner(proxyPort, probeToken, onReady, onError, {
  spawnProcess = spawn,
  findBinary = ensureCloudflaredBinary,
  waitForProbe = waitForTunnelReadiness,
  checkProbe = probeTunnel,
  healthIntervalMs = 5_000,
} = {}) {
  const probePath = '/__probe/' + probeToken;
  let active = null;
  let cancelled = false;

  const stopAttempt = (attempt, kill = true) => {
    if (active === attempt) active = null;
    attempt.controller.abort();
    if (!kill) return;
    const { child } = attempt;
    if (child.exitCode != null || child.signalCode != null) return;
    if (process.platform === 'win32' && child.pid) {
      spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
        .once('error', () => child.kill());
    } else {
      child.kill();
    }
  };

  const loseTunnel = (attempt, kill) => {
    stopAttempt(attempt, kill);
    onError('Đường link HTTPS đã mất kết nối. Bấm «Đổi link mới» để tạo lại mã QR.');
  };

  const watchTunnel = async (attempt, origin) => {
    const { signal } = attempt.controller;
    let failures = 0;
    try {
      while (!signal.aborted) {
        await delay(healthIntervalMs, undefined, { signal, ref: false });
        const healthy = await checkProbe(origin, probePath, { signal });
        if (signal.aborted || active !== attempt) return;
        failures = healthy ? 0 : failures + 1;
        if (failures >= 2) {
          loseTunnel(attempt, true);
          return;
        }
      }
    } catch {
      if (!signal.aborted && active === attempt) loseTunnel(attempt, true);
    }
  };

  const spawnAndWaitForOrigin = (command, args, provider, timeoutMs) =>
    new Promise((resolve) => {
      let child;
      try {
        child = spawnProcess(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
      } catch (err) {
        resolve({ ok: false, log: '', reason: err instanceof Error ? err.message : String(err) });
        return;
      }
      const attempt = { child, controller: new AbortController(), ready: false };
      active = attempt;
      let log = '';
      let settled = false;

      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        attempt.controller.signal.removeEventListener('abort', onAbort);
        if (!result.ok) stopAttempt(attempt, result.kill !== false);
        resolve(result);
      };
      const onAbort = () => finish({ ok: false, log, reason: 'Đã hủy', kill: false });
      const timer = setTimeout(() => finish({
        ok: false, log, reason: 'Hết thời gian chờ ' + provider,
      }), timeoutMs);
      attempt.controller.signal.addEventListener('abort', onAbort, { once: true });

      function onChunk(chunk) {
        const text = String(chunk);
        log = (log + text).slice(-8192);
        const extracted = extractTunnelOrigin(text) ?? extractTunnelOrigin(log);
        if (extracted?.provider === provider) {
          finish({ ok: true, attempt, url: extracted.origin, provider });
        }
      }

      function onExit(reason) {
        if (active !== attempt) return;
        if (!settled) {
          finish({ ok: false, log, reason, kill: false });
        } else if (attempt.ready) {
          loseTunnel(attempt, false);
        } else {
          stopAttempt(attempt, false);
        }
      }

      child.stdout?.on('data', onChunk);
      child.stderr?.on('data', onChunk);
      child.once('error', (err) => onExit(err.message));
      child.once('exit', (code) => onExit('Tiến trình đã thoát (' + (code ?? 'đã dừng') + ')'));
    });

  const publishIfReady = async (result, timeoutMs) => {
    const { attempt, url, provider } = result;
    const { signal } = attempt.controller;
    if (!await waitForProbe(url, probePath, { timeoutMs, signal })) {
      if (active === attempt) stopAttempt(attempt);
      return false;
    }
    if (cancelled || signal.aborted || active !== attempt) return false;
    attempt.ready = true;
    onReady(url, provider);
    void watchTunnel(attempt, url);
    return true;
  };

  void (async () => {
    let limited = false;
    let firstReason = '';
    try {
      const binPath = await findBinary();
      if (cancelled) return;
      const cf = await spawnAndWaitForOrigin(
        binPath,
        ['tunnel', '--url', 'http://127.0.0.1:' + proxyPort, '--no-autoupdate'],
        'cloudflared',
        18_000,
      );
      if (cancelled) return;
      if (cf.ok) {
        if (await publishIfReady(cf, 20_000)) return;
        firstReason = 'link Cloudflare chưa phản hồi';
      } else {
        limited = /\b429\b|Tunnelstore/i.test(cf.log);
        firstReason = cf.reason;
      }
    } catch (err) {
      if (active) stopAttempt(active);
      firstReason = err instanceof Error ? err.message : 'không tìm thấy cloudflared';
    }
    if (cancelled) return;

    const nullDev = process.platform === 'win32' ? 'NUL' : '/dev/null';
    const lhr = await spawnAndWaitForOrigin('ssh', [
      '-T',
      '-o', 'StrictHostKeyChecking=no',
      '-o', 'UserKnownHostsFile=' + nullDev,
      '-o', 'ConnectTimeout=10',
      '-o', 'BatchMode=yes',
      '-o', 'ServerAliveInterval=25',
      '-o', 'ServerAliveCountMax=3',
      '-o', 'ExitOnForwardFailure=yes',
      '-R', '80:127.0.0.1:' + proxyPort,
      'nokey@localhost.run',
    ], 'localhost.run', 15_000);
    if (cancelled) return;
    if (lhr.ok && await publishIfReady(lhr, 12_000)) return;
    if (cancelled) return;
    const detail = limited ? 'Cloudflare Quick Tunnel đang giới hạn kết nối (429)'
      : 'Không mở được Cloudflare (' + (firstReason || 'lỗi mạng') + ')';
    const fallbackReason = lhr.ok ? 'link chưa phản hồi' : lhr.reason;
    onError(detail + ' và máy chủ dự phòng cũng chưa sẵn sàng (' + fallbackReason
      + '). Bạn có thể đổi link mới hoặc dùng link Wi-Fi nếu ở cùng mạng.');
  })().catch(() => {
    if (active) stopAttempt(active);
    if (!cancelled) onError('Không kiểm tra được đường link HTTPS. Bấm «Đổi link mới» để thử lại.');
  });

  return {
    close() {
      cancelled = true;
      if (active) stopAttempt(active);
    },
  };
}

function bindProxyServer(sessionRef) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const session = sessionRef.current;
      if (!session || session.closed || session.expiresAtMs <= Date.now()) {
        res.statusCode = 503;
        res.end('Share session closed');
        return;
      }

      const rawUrl = req.url || '/';
      const parsed = new URL(rawUrl, 'http://127.0.0.1');

      if (req.method === 'GET' && parsed.pathname.startsWith('/__probe/')) {
        const token = parsed.pathname.slice('/__probe/'.length);
        if (timingSafeEqualStr(token, session.probeToken)) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end('ok');
          return;
        }
      }

      if (req.method === 'GET' && parsed.pathname.startsWith('/__share/')) {
        const token = parsed.pathname.slice('/__share/'.length);
        if (!timingSafeEqualStr(token, session.pairToken)) {
          res.statusCode = 403;
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(renderAuthRequiredHtml());
          return;
        }
        const cookieVal = encodeURIComponent(signCookie(session.id, session.cookieSecret));
        const secureAttr = isHttpsRequest(req, session) ? '; Secure' : '';
        res.statusCode = 302;
        res.setHeader(
          'Set-Cookie',
          `${COOKIE_NAME}=${cookieVal}; Path=/; HttpOnly; SameSite=Lax${secureAttr}; Max-Age=43200`,
        );
        res.setHeader('Location', '/?remote-partner=1');
        res.setHeader('Cache-Control', 'no-store');
        res.end('Redirecting...');
        return;
      }

      if (!verifyCookie(req.headers.cookie, session.id, session.cookieSecret)) {
        res.statusCode = 401;
        res.setHeader('Cache-Control', 'no-store');
        if (parsed.pathname.startsWith('/api/')) {
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(
            JSON.stringify({
              ok: false,
              code: 'UNAUTHENTICATED',
              message: 'Phiên link mời đã hết hạn hoặc máy chủ vừa khởi động lại — vui lòng mở lại mã QR mới nhất.',
            }),
          );
          return;
        }
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end(renderAuthRequiredHtml());
        return;
      }

      session.lastClientAtMs = Date.now();
      const forwardToUpstream = () => {
        const targetHeaders = {
        ...req.headers,
        host: `127.0.0.1:${session.targetPort}`,
        'x-olw-remote-share': '1',
        'x-forwarded-host': String(req.headers.host ?? ''),
        'x-forwarded-proto': isHttpsRequest(req, session) ? 'https' : 'http',
      };
      const isSseStream = parsed.pathname.startsWith('/api/dev-lan/events');
      const clientEnc = String(req.headers['accept-encoding'] ?? '');
      if (!isSseStream && clientEnc.includes('gzip')) {
        targetHeaders['accept-encoding'] = 'gzip';
      } else {
        delete targetHeaders['accept-encoding'];
      }
      if (isSseStream) {
        req.setTimeout?.(0);
        res.setTimeout?.(0);
        req.socket?.setNoDelay?.(true);
        res.socket?.setNoDelay?.(true);
      }

      const proxyReq = http.request(
        {
          hostname: '127.0.0.1',
          port: session.targetPort,
          path: rawUrl,
          method: req.method,
          headers: targetHeaders,
          agent: upstreamAgent,
        },
        (proxyRes) => {
          const outHeaders = { ...proxyRes.headers };
          const ctype = String(outHeaders['content-type'] ?? '');
          if (ctype.includes('text/event-stream') || isSseStream) {
            outHeaders['cache-control'] = 'no-cache, no-transform';
            outHeaders['x-accel-buffering'] = 'no';
            if (outHeaders['content-length']) {
              delete outHeaders['transfer-encoding'];
            }
          }
          res.writeHead(proxyRes.statusCode || 502, outHeaders);
          res.flushHeaders?.();
          proxyRes.pipe(res);
        },
      );
      if (isSseStream) {
        proxyReq.setTimeout?.(0);
      }

      res.on('close', () => {
        if (!res.writableEnded && !proxyReq.destroyed) proxyReq.destroy();
      });
      req.on('aborted', () => {
        if (!proxyReq.destroyed) proxyReq.destroy();
      });
      proxyReq.on('error', () => {
        if (!res.headersSent) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Upstream dev server unavailable');
        }
      });

      req.pipe(proxyReq);
      };

      const isStaticEligible =
        (req.method === 'GET' || req.method === 'HEAD') &&
        !parsed.pathname.startsWith('/api/') &&
        !parsed.pathname.startsWith('/__');

      if (isStaticEligible && remoteBuildInFlight) {
        void remoteBuildInFlight.then(() => {
          if (res.writableEnded) return;
          if (!tryServeRemoteStatic(req, res, parsed)) forwardToUpstream();
        });
        return;
      }
      if (isStaticEligible && tryServeRemoteStatic(req, res, parsed)) {
        return;
      }
      forwardToUpstream();
    });

    server.on('upgrade', (req, socket, head) => {
      const session = sessionRef.current;
      if (
        !session ||
        session.closed ||
        session.expiresAtMs <= Date.now() ||
        !verifyCookie(req.headers.cookie, session.id, session.cookieSecret)
      ) {
        socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      if (String(req.headers.upgrade ?? '').toLowerCase() !== 'websocket') {
        socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }
      const upgradePath = new URL(req.url || '/', 'http://127.0.0.1').pathname;
      const wsProtocol = String(req.headers['sec-websocket-protocol'] ?? '').toLowerCase();
      const isAllowedWs =
        upgradePath === '/api/dev-lan/ws' ||
        (upgradePath === '/' && wsProtocol.includes('vite-hmr')) ||
        upgradePath.startsWith('/@vite');
      if (!isAllowedWs) {
        socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
        socket.destroy();
        return;
      }

      session.lastClientAtMs = Date.now();
      socket.setNoDelay?.(true);

      const upstream = net.connect(session.targetPort, '127.0.0.1', () => {
        upstream.setNoDelay?.(true);
        const rawHost = String(req.headers.host ?? '');
        const forwardedProto = isHttpsRequest(req, session) ? 'https' : 'http';
        const headerLines = [`${req.method || 'GET'} ${req.url || '/'} HTTP/${req.httpVersion || '1.1'}`];
        for (const [k, v] of Object.entries(req.headers)) {
          const lower = k.toLowerCase();
          if (
            lower === 'host' ||
            lower === 'x-olw-remote-share' ||
            lower === 'x-forwarded-host' ||
            lower === 'x-forwarded-proto'
          ) {
            continue;
          }
          if (v !== undefined) {
            headerLines.push(`${k}: ${Array.isArray(v) ? v.join(', ') : v}`);
          }
        }
        headerLines.push(`Host: 127.0.0.1:${session.targetPort}`);
        headerLines.push('x-olw-remote-share: 1');
        if (rawHost) headerLines.push(`x-forwarded-host: ${rawHost}`);
        headerLines.push(`x-forwarded-proto: ${forwardedProto}`);
        headerLines.push('', '');
        upstream.write(headerLines.join('\r\n'));
        if (head && head.length) upstream.write(head);
        socket.pipe(upstream);
        upstream.pipe(socket);
      });
      session.upgradeSockets ??= new Set();
      session.upgradeSockets.add(socket);
      session.upgradeSockets.add(upstream);
      const teardown = () => {
        session.upgradeSockets?.delete(socket);
        session.upgradeSockets?.delete(upstream);
        if (!socket.destroyed) socket.destroy();
        if (!upstream.destroyed) upstream.destroy();
      };
      upstream.on('error', teardown);
      upstream.on('close', teardown);
      socket.on('error', teardown);
      socket.on('close', teardown);
    });

    server.requestTimeout = 0;
    server.keepAliveTimeout = 65_000;
    server.on('error', reject);
    server.listen(0, '0.0.0.0', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Failed to bind share proxy port'));
        return;
      }
      resolve({ server, port: addr.port });
    });
  });
}

function buildInfo(session) {
  if (!session || session.closed || session.expiresAtMs <= Date.now()) {
    return {
      active: false,
      tunnelStatus: 'idle',
      provider: null,
      shareUrl: null,
      lanShareUrl: null,
      tunnelError: null,
      expiresAtMs: null,
      lastClientAtMs: null,
    };
  }
  const rawLanShareUrl = session.recommendedLanIp
    ? `http://${session.recommendedLanIp}:${session.proxyPort}/__share/${session.pairToken}`
    : null;
  const publicShareUrl = session.tunnelStatus === 'ready' && session.tunnelOrigin
    ? `${session.tunnelOrigin}/__share/${session.pairToken}`
    : null;
  // Never expose a temporary 192.168.x.x LAN URL while the HTTPS tunnel is starting or once ready;
  // LAN fallback is exposed only if public tunneling genuinely errored or tunnel=false (local testing).
  const allowLanFallback = !publicShareUrl && (session.tunnelStatus === 'error' || session.tunnelStatus === 'idle');
  const lanShareUrl = allowLanFallback ? rawLanShareUrl : null;
  return {
    active: true,
    tunnelStatus: session.tunnelStatus,
    provider: session.provider,
    shareUrl: publicShareUrl || lanShareUrl,
    publicShareUrl,
    lanShareUrl,
    tunnelError: session.tunnelError,
    expiresAtMs: session.expiresAtMs,
    lastClientAtMs: session.lastClientAtMs,
    proxyPort: session.proxyPort,
    probePath: `/__probe/${session.probeToken}`,
    sharePath: `/__share/${session.pairToken}`,
  };
}

export function getRemoteShareStatus() {
  const state = getGlobalState();
  if (state.session && (state.session.closed || state.session.expiresAtMs <= Date.now())) {
    void stopRemoteShare();
    return buildInfo(null);
  }
  return buildInfo(state.session);
}

export async function stopRemoteShare() {
  const state = getGlobalState();
  const session = state.session;
  state.session = null;
  if (!session) return false;
  session.closed = true;
  if (session.expiryTimer) {
    clearTimeout(session.expiryTimer);
    session.expiryTimer = null;
  }
  try {
    session.tunnelHandle?.close?.();
  } catch {
    /* ignore */
  }
  if (session.upgradeSockets) {
    for (const sock of session.upgradeSockets) {
      try {
        sock.destroy();
      } catch {
        /* ignore */
      }
    }
    session.upgradeSockets.clear();
  }
  await new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(guard);
      resolve();
    };
    const guard = setTimeout(done, 500);
    guard.unref?.();
    try {
      session.proxyServer.closeAllConnections?.();
      session.proxyServer.close(() => done());
    } catch {
      done();
    }
  });
  return true;
}

export async function startRemoteShare(options) {
  const state = getGlobalState();
  const existing = state.session;
  const targetPort = Number(options?.targetPort);
  if (!Number.isFinite(targetPort) || targetPort <= 0) {
    throw new Error('Cần targetPort hợp lệ của Vite dev server.');
  }

  if (existing && !existing.closed && existing.expiresAtMs > Date.now() && existing.targetPort === targetPort && !options?.refresh) {
    void ensureRemoteCoupleBundle(false);
    return buildInfo(existing);
  }

  await stopRemoteShare();
  void ensureRemoteCoupleBundle(Boolean(options?.refresh));

  const sessionRef = { current: null };
  const { server, port } = await bindProxyServer(sessionRef);
  const lanList = rankLanAddresses(options?.interfaces);
  const recommendedLanIp = lanList[0]?.address ?? null;
  const wantTunnel = options?.tunnel !== false;
  const ttlMs = Math.max(5_000, options?.ttlMs ?? DEFAULT_TTL_MS);

  const session = {
    id: crypto.randomUUID(),
    pairToken: crypto.randomBytes(24).toString('base64url'),
    cookieSecret: crypto.randomBytes(32).toString('base64url'),
    probeToken: crypto.randomBytes(12).toString('base64url'),
    targetPort,
    proxyServer: server,
    proxyPort: port,
    recommendedLanIp,
    tunnelStatus: wantTunnel ? 'starting' : 'idle',
    provider: wantTunnel ? null : 'lan',
    tunnelOrigin: null,
    tunnelError: null,
    tunnelHandle: null,
    expiresAtMs: Date.now() + ttlMs,
    lastClientAtMs: null,
    expiryTimer: null,
    closed: false,
  };
  sessionRef.current = session;
  state.session = session;

  session.expiryTimer = setTimeout(() => {
    if (getGlobalState().session?.id === session.id) {
      void stopRemoteShare();
    }
  }, ttlMs);
  session.expiryTimer.unref?.();

  if (wantTunnel) {
    const spawner = options?.tunnelSpawner ?? defaultTunnelSpawner;
    const handle = await spawner(
      port,
      session.probeToken,
      (origin, provider) => {
        if (session.closed) return;
        session.tunnelOrigin = origin;
        session.provider = provider || 'cloudflared';
        session.tunnelStatus = 'ready';
        session.tunnelError = null;
      },
      (errText) => {
        if (session.closed) return;
        session.tunnelOrigin = null;
        session.provider = null;
        session.tunnelStatus = 'error';
        session.tunnelError = errText;
      },
    );
    if (session.closed) handle?.close?.();
    else session.tunnelHandle = handle;
  }

  return buildInfo(session);
}
