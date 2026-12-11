import { Server as HttpServer } from 'node:http';
import { Server, Socket } from 'socket.io';
import { logger } from '../lib/logger';
import { verifyAccessToken } from '../lib/tokens';
import { UserModel } from '../models/User';
import { DeviceModel } from '../models/Device';
import { AuthContext, resolveScope } from '../services/scopeService';
import { getSettings } from '../services/classifyService';
import { RawState } from '../config/constants';

interface SocketUser extends AuthContext {
  socketId: string;
}

let io: Server | null = null;
const connected = new Map<string, SocketUser>();

export function initSockets(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: { origin: true, credentials: true },
    serveClient: false,
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string) ||
        (socket.handshake.query?.token as string) ||
        (socket.handshake.headers.authorization ?? '').replace('Bearer ', '');
      if (!token) return next(new Error('AUTH_REQUIRED'));

      const claims = verifyAccessToken(token);
      const user = await UserModel.findById(claims.sub).lean();
      if (!user || user.status !== 'active') return next(new Error('AUTH_ACCOUNT_DISABLED'));

      const scope = await resolveScope(String(user._id));
      if (!scope) return next(new Error('AUTH_ACCOUNT_DISABLED'));

      socket.data.user = scope;
      next();
    } catch (err) {
      next(err as Error);
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as AuthContext;
    connected.set(socket.id, { ...user, socketId: socket.id });

    socket.join(`user:${user.userId}`);
    if (user.role === 'admin') socket.join('admins');
    if (user.role === 'manager') {
      socket.join('managers');
      user.managedTeamIds.forEach((teamId) => socket.join(`team:${teamId}`));
    }
    if (user.teamId) socket.join(`team:${user.teamId}`);

    socket.emit('connected', { userId: user.userId, role: user.role, serverTime: new Date().toISOString() });

    socket.on('agent:heartbeat', async (payload: unknown, ack?: (response: unknown) => void) => {
      try {
        const body = (payload ?? {}) as {
          deviceKey?: string;
          state?: RawState;
          appName?: string;
          windowTitle?: string;
        };
        if (!body.deviceKey) {
          ack?.({ ok: false, error: 'deviceKey is required' });
          return;
        }

        const device = await DeviceModel.findOne({ deviceKey: body.deviceKey, employeeId: user.userId });
        if (!device) {
          ack?.({ ok: false, error: 'DEVICE_UNKNOWN' });
          return;
        }

        const settings = await getSettings();
        const now = new Date();
        device.lastHeartbeatAt = now;
        device.status = body.state === 'idle' ? 'idle' : 'online';
        device.lastState = body.state ?? device.lastState;
        device.lastApp = body.appName ?? device.lastApp;
        device.ipAddress = socket.handshake.address ?? device.ipAddress;
        await device.save();

        emitDeviceStatus({
          deviceId: String(device._id),
          employeeId: user.userId,
          status: device.status,
          lastState: device.lastState,
          lastApp: device.lastApp,
          lastHeartbeatAt: now.toISOString(),
        });

        ack?.({
          ok: true,
          serverTime: now.toISOString(),
          settings: {
            idleThresholdSec: settings.idleThresholdSec,
            screenshotIntervalSec: settings.screenshotIntervalSec,
            captureScreenshots: settings.captureScreenshots,
            trackWindowTitles: settings.trackWindowTitles,
            agentEnabled: settings.agentEnabled,
          },
        });
      } catch (err) {
        logger.error({ err }, 'heartbeat failed');
        ack?.({ ok: false, error: 'INTERNAL' });
      }
    });

    socket.on('disconnect', () => {
      connected.delete(socket.id);
    });
  });

  return io;
}

function emit(room: string, event: string, payload: unknown): void {
  io?.to(room).emit(event, payload);
}

async function teamIdOf(employeeId: string): Promise<string | null> {
  const user = await UserModel.findById(employeeId).select('teamId').lean();
  return user?.teamId ? String(user.teamId) : null;
}

/** Admins see everything; managers only get events for their own teams. */
async function emitScoped(employeeId: string, event: string, payload: unknown): Promise<void> {
  const teamId = await teamIdOf(employeeId);
  emit('admins', event, payload);
  emit(`user:${employeeId}`, event, payload);
  if (teamId) emit(`team:${teamId}`, event, payload);
}

export async function emitDeviceStatus(payload: {
  deviceId: string;
  employeeId: string;
  status: string;
  lastState: string;
  lastApp: string;
  lastHeartbeatAt: string;
}): Promise<void> {
  await emitScoped(payload.employeeId, 'device:status', payload);
}

export async function emitActivityIngested(payload: {
  employeeId: string;
  date: string;
  eventCount: number;
}): Promise<void> {
  await emitScoped(payload.employeeId, 'activity:ingested', payload);
}

export async function emitSummaryUpdated(payload: {
  employeeId: string;
  date: string;
  productivityScore: number | null;
  activeSec: number;
  idleSec: number;
  breakSec: number;
}): Promise<void> {
  await emitScoped(payload.employeeId, 'summary:updated', payload);
}

export async function emitScreenshotNew(payload: { employeeId: string; screenshot: unknown }): Promise<void> {
  await emitScoped(payload.employeeId, 'screenshot:new', payload);
}

export function emitSettingsUpdated(settings: unknown): void {
  io?.emit('settings:updated', { settings });
}

export function connectedCount(): number {
  return connected.size;
}
