import { io, Socket } from 'socket.io-client';
import { store } from '../app/store';
import { baseApi, tokenStore } from '../api/baseApi';
import { deviceStatusReceived, pushFeed, setConnected } from '../features/realtime/realtimeSlice';

let socket: Socket | null = null;

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL ?? '/';

export function connectSocket(): Socket | null {
  const token = tokenStore.access;
  if (!token) return null;
  if (socket) return socket;

  socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket', 'polling'] });

  socket.on('connect', () => store.dispatch(setConnected(true)));
  socket.on('disconnect', () => store.dispatch(setConnected(false)));
  socket.on('connect_error', () => store.dispatch(setConnected(false)));

  socket.on('device:status', (payload: { employeeId: string; status: 'online' | 'idle' | 'offline'; lastApp: string; lastHeartbeatAt: string }) => {
    store.dispatch(deviceStatusReceived(payload));
    store.dispatch(
      pushFeed({
        employeeId: payload.employeeId,
        kind: 'device',
        message: `Agent ${payload.status}${payload.lastApp ? ` — ${payload.lastApp}` : ''}`,
      }),
    );
    store.dispatch(baseApi.util.invalidateTags(['Live', 'Devices', 'Employees']));
  });

  socket.on('activity:ingested', (payload: { employeeId: string; date: string; eventCount: number }) => {
    store.dispatch(
      pushFeed({
        employeeId: payload.employeeId,
        kind: 'activity',
        message: `${payload.eventCount} activity event${payload.eventCount === 1 ? '' : 's'} received`,
      }),
    );
    store.dispatch(
      baseApi.util.invalidateTags(['Timeline', 'Events', 'Summaries', 'Analytics', 'Report', 'ProductUsage', 'Products']),
    );
  });

  socket.on('summary:updated', (payload: { employeeId: string; date: string; productivityScore: number | null }) => {
    store.dispatch(
      pushFeed({
        employeeId: payload.employeeId,
        kind: 'summary',
        message: `Day summary refreshed — score ${payload.productivityScore ?? '—'}%`,
      }),
    );
    store.dispatch(baseApi.util.invalidateTags(['Timeline', 'Summaries', 'Analytics', 'Employees', 'Teams']));
  });

  socket.on('screenshot:new', (payload: { employeeId: string }) => {
    store.dispatch(pushFeed({ employeeId: payload.employeeId, kind: 'screenshot', message: 'New screenshot captured' }));
    store.dispatch(baseApi.util.invalidateTags(['Screenshots']));
  });

  socket.on('settings:updated', () => {
    store.dispatch(baseApi.util.invalidateTags(['Settings']));
  });

  return socket;
}

export function disconnectSocket(): void {
  socket?.disconnect();
  socket = null;
  store.dispatch(setConnected(false));
}
