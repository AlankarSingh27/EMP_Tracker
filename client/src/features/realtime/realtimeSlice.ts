import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { DeviceStatus } from '../../api/types';

export interface FeedItem {
  id: string;
  employeeId: string;
  kind: 'activity' | 'screenshot' | 'summary' | 'device';
  message: string;
  at: string;
}

interface DeviceSnapshot {
  status: DeviceStatus;
  lastApp: string;
  lastHeartbeatAt: string;
}

interface RealtimeState {
  connected: boolean;
  feed: FeedItem[];
  devices: Record<string, DeviceSnapshot>;
}

const initialState: RealtimeState = {
  connected: false,
  feed: [],
  devices: {},
};

const realtimeSlice = createSlice({
  name: 'realtime',
  initialState,
  reducers: {
    setConnected(state, action: PayloadAction<boolean>) {
      state.connected = action.payload;
    },
    deviceStatusReceived(
      state,
      action: PayloadAction<{
        employeeId: string;
        status: DeviceStatus;
        lastApp: string;
        lastHeartbeatAt: string;
      }>,
    ) {
      state.devices[action.payload.employeeId] = {
        status: action.payload.status,
        lastApp: action.payload.lastApp,
        lastHeartbeatAt: action.payload.lastHeartbeatAt,
      };
    },
    pushFeed(state, action: PayloadAction<Omit<FeedItem, 'id' | 'at'>>) {
      state.feed.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        at: new Date().toISOString(),
        ...action.payload,
      });
      if (state.feed.length > 25) state.feed.pop();
    },
    clearFeed(state) {
      state.feed = [];
    },
  },
});

export const { setConnected, deviceStatusReceived, pushFeed, clearFeed } = realtimeSlice.actions;
export default realtimeSlice.reducer;
