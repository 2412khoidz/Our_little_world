import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Plugin } from 'vite';
import type { PhysicalDevLanDatabase } from '../src/server/devLanPhysicalInventoryRoute';

export interface DevLanMiddleware {
  (req: IncomingMessage, res: ServerResponse, next?: () => void): Promise<void>;
  handleUpgrade: (req: IncomingMessage, socket: Duplex, head: Buffer) => boolean;
  getWorldStateMeta?: (worldId: string) => { stateVersion: number; domainVersions: Record<string, number> };
  getRoomDebugStats?: (worldId: string) => unknown;
  closeAll: () => void;
}

export function createDevLanHandler(options?: {
  stateFilePath?: string;
  getTryHandleFarmDevLan?: () => unknown;
  getTryHandleDonorDevLan?: () => unknown;
  getTryHandlePhysicalInventory?: () => unknown;
  worldFishingEnabled?: boolean;
  migrateWorldInventory?: (db: PhysicalDevLanDatabase, worldId: string) => boolean;
  getCreateLivingWorld?: () => unknown;
  getWorldAdminRules?: () => unknown;
  adminEnvironment?: NodeJS.ProcessEnv;
  farmAuthority?: { nowMs?: () => number; playerPosition?: (worldId: string, userId: string) => unknown };
  wsOptions?: {
    heartbeatIntervalMs?: number;
    maxMissedPongs?: number;
    disconnectGraceMs?: number;
    sseGraceMs?: number;
    sseKeepaliveMs?: number;
  };
}): DevLanMiddleware;
export function devLanServerPlugin(options?: { physicalInventory?: boolean; stateFilePath?: string; farmAuthority?: { nowMs?: () => number }; adminEnvironment?: NodeJS.ProcessEnv }): Plugin;
