import { once } from 'node:events';
import { WebSocket } from 'ws';
import { readFileSync } from 'node:fs';

const { plotAnchors } = JSON.parse(readFileSync(
  new URL('../../src/shared/world/farmPlotContract.v1.json', import.meta.url), 'utf8',
)) as { plotAnchors: { tileX: number; tileY: number }[] };

function waitFor(socket: WebSocket, type: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('message', read);
      reject(new Error('Dev LAN did not send ' + type));
    }, 3500);
    function read(raw: Buffer) {
      if (JSON.parse(raw.toString()).type !== type) return;
      clearTimeout(timer);
      socket.off('message', read);
      resolve();
    }
    socket.on('message', read);
  });
}

export async function farmTransport(root: string, worldId: string, userId: string) {
  const sessionId = 'farm-test-' + userId;
  const url = new URL(root.replace(/^http/, 'ws') + '/ws');
  url.search = new URLSearchParams({ worldId, userId, sessionId }).toString();
  const socket = new WebSocket(url);
  try {
    await once(socket, 'open');
    const welcome = waitFor(socket, 'welcome');
    socket.send(JSON.stringify({ type: 'hello', worldId, userId, sessionId, connectionSeq: 1,
      presence: { userId, sessionId, mapId: 'farm', nickname: 'Test', avatarConfig: {},
        tileX: 4, tileY: 4, facing: 'down', updatedAtMs: Date.now() } }));
    await welcome;
  } catch (error) {
    socket.terminate();
    throw error;
  }
  let seq = 0;
  async function standOnTile(tileX: number, tileY: number, mapId = 'farm') {
    const pong = waitFor(socket, 'pong');
    socket.send(JSON.stringify({ type: 'movement', packet: { worldId, userId, sessionId,
      seq: ++seq, mapId, facing: 'down', anim: 'idle',
      x: (tileX + 0.5) * 16, y: (tileY + 0.5) * 16 } }));
    socket.send(JSON.stringify({ type: 'ping', clientSentMonoMs: performance.now() }));
    await pong;
  }
  return {
    close() { socket.terminate(); },
    standOnTile,
    async standAt(plotId: number) {
      const tile = plotAnchors[plotId];
      if (tile) await standOnTile(tile.tileX, tile.tileY);
    },
  };
}
