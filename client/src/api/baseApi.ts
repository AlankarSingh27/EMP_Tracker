import { createApi, fetchBaseQuery, BaseQueryFn, FetchArgs, FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { clearSession, setSession } from '../features/auth/authSlice';
import type { AuthSession } from './types';

const ACCESS_KEY = 'fm_access_token';
const REFRESH_KEY = 'fm_refresh_token';

export const tokenStore = {
  get access(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  },
  get refresh(): string | null {
    return localStorage.getItem(REFRESH_KEY);
  },
  save(accessToken: string, refreshToken: string): void {
    localStorage.setItem(ACCESS_KEY, accessToken);
    localStorage.setItem(REFRESH_KEY, refreshToken);
  },
  clear(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

const rawBaseQuery = fetchBaseQuery({
  baseUrl: import.meta.env.VITE_API_URL ?? '/api/v1',
  prepareHeaders: (headers) => {
    const token = tokenStore.access;
    if (token) headers.set('authorization', `Bearer ${token}`);
    return headers;
  },
});

/** Silently refreshes the access token once before giving up and signing the user out. */
const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extraOptions,
) => {
  let result = await rawBaseQuery(args, api, extraOptions);

  if (result.error?.status === 401 && tokenStore.refresh) {
    const refreshed = await rawBaseQuery(
      { url: '/auth/refresh', method: 'POST', body: { refreshToken: tokenStore.refresh } },
      api,
      extraOptions,
    );

    if (refreshed.data) {
      const session = (refreshed.data as { data: AuthSession }).data;
      tokenStore.save(session.accessToken, session.refreshToken);
      api.dispatch(setSession(session));
      result = await rawBaseQuery(args, api, extraOptions);
    } else {
      tokenStore.clear();
      api.dispatch(clearSession());
    }
  } else if (result.error?.status === 401) {
    tokenStore.clear();
    api.dispatch(clearSession());
  }

  return result;
};

export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: [
    'Me',
    'Employees',
    'Employee',
    'Teams',
    'TeamHistory',
    'TeamTrend',
    'Devices',
    'Timeline',
    'Events',
    'Summaries',
    'Screenshots',
    'Analytics',
    'Live',
    'Company',
    'Products',
    'ProductUsage',
    'Settings',
    'Report',
  ],
  endpoints: () => ({}),
});

export const unwrap = <T,>(response: { data: T }) => response.data;

/** <img> cannot send an Authorization header, so the file route also accepts ?token=. */
export function screenshotSrc(shot: { url: string }): string {
  const token = tokenStore.access;
  return token ? `${shot.url}?token=${encodeURIComponent(token)}` : shot.url;
}
