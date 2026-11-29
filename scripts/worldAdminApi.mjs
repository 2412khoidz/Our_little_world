import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const SESSION_MS = 30 * 60_000;
const LOGIN_WINDOW_MS = 60_000;
const MAX_ATTEMPTS = 8;
const PATH = '/api/world-admin';

function reply(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function readInput(req) {
  let text = '';
  req.setEncoding('utf8');
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 12_000) throw new Error('Request too large');
  }
  return JSON.parse(text || '{}');
}

export function createWorldAdminApi({ getWorlds, getState, getBackup, updateState, getRulesModule, env = process.env }) {
  const username = env.OLW_ADMIN_USERNAME;
  const match = /^([a-f0-9]{32}):([a-f0-9]{128})$/i.exec(env.OLW_ADMIN_PASSWORD_HASH ?? '');
  const origin = env.OLW_ADMIN_ORIGIN;
  let enabled = false;
  try {
    const url = new URL(origin);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
    enabled = Boolean(username && match && url.origin === origin && (url.protocol === 'https:' || loopback && url.protocol === 'http:'));
  } catch { /* An unconfigured host leaves the endpoint disabled. */ }
  const sessions = new Map();
  let attempts = [];

  return async (req, res, url) => {
    if (!url.pathname.startsWith(PATH + '/')) return false;
    const route = url.pathname.slice(PATH.length);
    const fail = (status, message) => reply(res, status, { ok: false, message });
    if (!enabled) {
      fail(404, 'Máy chủ chưa mở bảng điều hành.');
      return true;
    }
    const now = Date.now();
    for (const [token, until] of sessions) if (until <= now) sessions.delete(token);
    if (req.method === 'POST' && (req.headers.origin !== origin || !req.headers['content-type']?.startsWith('application/json'))) {
      fail(403, 'Yêu cầu nằm ngoài trang điều hành.');
      return true;
    }
    try {
      if (req.method === 'POST' && route === '/login') {
        attempts = attempts.filter((time) => time + LOGIN_WINDOW_MS > now);
        if (attempts.length >= MAX_ATTEMPTS) {
          fail(429, 'Thử lại sau ít phút.');
          return true;
        }
        attempts.push(now);
        const input = await readInput(req);
        if (typeof input?.password !== 'string' || input.password.length > 256 || typeof input.username !== 'string') {
          fail(400, 'Thông tin đăng nhập không hợp lệ.');
          return true;
        }
        const candidate = await derive(input.password, match[1], 64, { N: 65536, maxmem: 96 * 1024 * 1024 });
        if (!timingSafeEqual(candidate, Buffer.from(match[2], 'hex')) || input.username !== username) {
          fail(401, 'Thông tin đăng nhập không đúng.');
          return true;
        }
        const token = randomBytes(32).toString('base64url');
        sessions.set(token, now + SESSION_MS);
        reply(res, 200, { ok: true, data: { token } });
        return true;
      }

      const token = /^Bearer ([\w-]{43})$/.exec(req.headers.authorization ?? '')?.[1];
      if (!sessions.has(token)) {
        fail(401, 'Hãy đăng nhập bằng tài khoản điều hành.');
        return true;
      }
      if (req.method === 'POST' && route === '/logout') {
        sessions.delete(token);
        reply(res, 200, { ok: true });
        return true;
      }
      if (req.method === 'GET' && route === '/worlds') {
        reply(res, 200, { ok: true, data: getWorlds() });
        return true;
      }
      const worldId = url.searchParams.get('worldId');
      if (!['/environment', '/environment/backup'].includes(route) || !worldId || !getWorlds().some(({ id }) => id === worldId)) {
        fail(404, 'Không tìm thấy thế giới.');
        return true;
      }
      if (req.method === 'GET') {
        reply(res, 200, { ok: true, data: await (route.endsWith('/backup') ? getBackup(worldId) : getState(worldId)) });
      } else if (req.method === 'POST' && route === '/environment') {
        const rulesModule = await getRulesModule();
        if (!rulesModule) {
          fail(503, 'Máy chủ chưa sẵn sàng.');
          return true;
        }
        const parsed = rulesModule.worldAdminChange.safeParse(await readInput(req));
        if (!parsed.success) {
          fail(400, 'Thiết lập không hợp lệ. Kiểm tra thời gian, thời tiết và tổng tỷ lệ 100%.');
          return true;
        }
        const result = await updateState(worldId, username, parsed.data, rulesModule);
        if (result.status !== 200) fail(result.status, result.message);
        else reply(res, 200, { ok: true, data: result.data });
      } else {
        fail(405, 'Thao tác chưa được hỗ trợ.');
      }
    } catch (error) {
      if (error instanceof SyntaxError || error.message === 'Request too large') fail(400, 'Yêu cầu không hợp lệ.');
      else fail(500, 'Không thể đọc hoặc lưu cấu hình thế giới.');
    }
    return true;
  };
}