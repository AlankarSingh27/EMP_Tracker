import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export interface Toast {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

interface UiState {
  sidebarCollapsed: boolean;
  toasts: Toast[];
}

const initialState: UiState = {
  sidebarCollapsed: localStorage.getItem('fm_sidebar') === 'collapsed',
  toasts: [],
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toggleSidebar(state) {
      state.sidebarCollapsed = !state.sidebarCollapsed;
      localStorage.setItem('fm_sidebar', state.sidebarCollapsed ? 'collapsed' : 'expanded');
    },
    pushToast(state, action: PayloadAction<Omit<Toast, 'id'>>) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      state.toasts.push({ id, ...action.payload });
      if (state.toasts.length > 4) state.toasts.shift();
    },
    dismissToast(state, action: PayloadAction<string>) {
      state.toasts = state.toasts.filter((toast) => toast.id !== action.payload);
    },
  },
});

export const { toggleSidebar, pushToast, dismissToast } = uiSlice.actions;
export default uiSlice.reducer;
