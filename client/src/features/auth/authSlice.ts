import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import type { AuthSession, User } from '../../api/types';

const USER_KEY = 'fm_user';

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

interface AuthState {
  user: User | null;
}

const initialState: AuthState = { user: readStoredUser() };

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setSession(state, action: PayloadAction<AuthSession>) {
      state.user = action.payload.user;
      localStorage.setItem(USER_KEY, JSON.stringify(action.payload.user));
    },
    setUser(state, action: PayloadAction<User>) {
      state.user = action.payload;
      localStorage.setItem(USER_KEY, JSON.stringify(action.payload));
    },
    clearSession(state) {
      state.user = null;
      localStorage.removeItem(USER_KEY);
    },
  },
});

export const { setSession, setUser, clearSession } = authSlice.actions;
export default authSlice.reducer;
