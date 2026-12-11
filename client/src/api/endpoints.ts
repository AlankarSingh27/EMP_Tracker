import { baseApi } from './baseApi';
import type {
  ActivityEvent,
  AnalyticsOverview,
  AuthSession,
  Company,
  CompanyOverview,
  DailySummary,
  Device,
  EmployeeRow,
  LeaderboardRow,
  LiveDevice,
  PageMeta,
  Product,
  ProductUsage,
  ReportRow,
  Screenshot,
  SeriesPoint,
  Settings,
  SummaryApp,
  SummarySite,
  Team,
  TeamHistoryEntry,
  TeamTrendPoint,
  TimelineResponse,
  User,
} from './types';

interface Envelope<T> {
  data: T;
  meta: PageMeta;
}

interface ListResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

const listTransform = <T,>(response: Envelope<{ items: T[] }>): ListResult<T> => ({
  items: response.data.items,
  total: response.meta.total ?? response.data.items.length,
  page: response.meta.page ?? 1,
  pageSize: response.meta.pageSize ?? response.data.items.length,
});

export const api = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    login: builder.mutation<AuthSession, { email: string; password: string }>({
      query: (body) => ({ url: '/auth/login', method: 'POST', body }),
      transformResponse: (response: Envelope<AuthSession>) => response.data,
      invalidatesTags: ['Me'],
    }),
    me: builder.query<User, void>({
      query: () => '/auth/me',
      transformResponse: (response: Envelope<User>) => response.data,
      providesTags: ['Me'],
    }),
    changePassword: builder.mutation<{ ok: boolean }, { currentPassword: string; newPassword: string }>({
      query: (body) => ({ url: '/auth/password', method: 'PATCH', body }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
    }),

    employees: builder.query<
      ListResult<EmployeeRow>,
      { search?: string; teamId?: string; role?: string; status?: string; page?: number; pageSize?: number }
    >({
      query: (params) => ({ url: '/employees', params }),
      transformResponse: listTransform<EmployeeRow>,
      providesTags: ['Employees'],
    }),
    employee: builder.query<EmployeeRow, string>({
      query: (id) => `/employees/${id}`,
      transformResponse: (response: Envelope<EmployeeRow>) => response.data,
      providesTags: (_result, _error, id) => [{ type: 'Employee', id }],
    }),
    createEmployee: builder.mutation<EmployeeRow, Partial<EmployeeRow> & { password: string }>({
      query: (body) => ({ url: '/employees', method: 'POST', body }),
      transformResponse: (response: Envelope<EmployeeRow>) => response.data,
      invalidatesTags: ['Employees', 'Teams', 'TeamHistory'],
    }),
    updateEmployee: builder.mutation<EmployeeRow, { id: string; body: Partial<EmployeeRow> }>({
      query: ({ id, body }) => ({ url: `/employees/${id}`, method: 'PATCH', body }),
      transformResponse: (response: Envelope<EmployeeRow>) => response.data,
      invalidatesTags: (_result, _error, { id }) => ['Employees', { type: 'Employee', id }, 'Teams', 'TeamHistory'],
    }),
    deactivateEmployee: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/employees/${id}`, method: 'DELETE' }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
      invalidatesTags: ['Employees'],
    }),
    resetEmployeePassword: builder.mutation<{ ok: boolean }, { id: string; newPassword: string }>({
      query: ({ id, newPassword }) => ({ url: `/employees/${id}/reset-password`, method: 'POST', body: { newPassword } }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
    }),

    teams: builder.query<Team[], void>({
      query: () => '/teams',
      transformResponse: (response: Envelope<{ items: Team[] }>) => response.data.items,
      providesTags: ['Teams'],
    }),
    createTeam: builder.mutation<Team, Partial<Team>>({
      query: (body) => ({ url: '/teams', method: 'POST', body }),
      transformResponse: (response: Envelope<Team>) => response.data,
      invalidatesTags: ['Teams', 'TeamHistory', 'Company'],
    }),
    updateTeam: builder.mutation<Team, { id: string; body: Partial<Team> }>({
      query: ({ id, body }) => ({ url: `/teams/${id}`, method: 'PATCH', body }),
      transformResponse: (response: Envelope<Team>) => response.data,
      invalidatesTags: ['Teams', 'TeamHistory', 'Company'],
    }),
    deleteTeam: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/teams/${id}`, method: 'DELETE' }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
      invalidatesTags: ['Teams', 'Company'],
    }),
    teamHistory: builder.query<TeamHistoryEntry[], { teamId: string; limit?: number }>({
      query: ({ teamId, limit = 50 }) => ({ url: `/teams/${teamId}/history`, params: { limit } }),
      transformResponse: (response: Envelope<{ items: TeamHistoryEntry[] }>) => response.data.items,
      providesTags: ['TeamHistory'],
    }),
    teamTrend: builder.query<TeamTrendPoint[], { teamId: string; from?: string; to?: string }>({
      query: ({ teamId, from, to }) => ({ url: `/teams/${teamId}/trend`, params: { from, to } }),
      transformResponse: (response: Envelope<{ items: TeamTrendPoint[] }>) => response.data.items,
      providesTags: ['TeamTrend'],
    }),

    devices: builder.query<Device[], { employeeId?: string; status?: string }>({
      query: (params) => ({ url: '/devices', params }),
      transformResponse: (response: Envelope<{ items: Device[] }>) => response.data.items,
      providesTags: ['Devices'],
    }),
    updateDevice: builder.mutation<Device, { id: string; isActive: boolean }>({
      query: ({ id, isActive }) => ({ url: `/devices/${id}`, method: 'PATCH', body: { isActive } }),
      transformResponse: (response: Envelope<Device>) => response.data,
      invalidatesTags: ['Devices', 'Live'],
    }),
    deleteDevice: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/devices/${id}`, method: 'DELETE' }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
      invalidatesTags: ['Devices', 'Live'],
    }),

    timeline: builder.query<TimelineResponse, { employeeId: string; date?: string }>({
      query: (params) => ({ url: '/activity/timeline', params }),
      transformResponse: (response: Envelope<TimelineResponse>) => response.data,
      providesTags: ['Timeline'],
    }),
    events: builder.query<
      ListResult<ActivityEvent>,
      { employeeId?: string; date?: string; state?: string; appName?: string; page?: number; pageSize?: number }
    >({
      query: (params) => ({ url: '/activity/events', params }),
      transformResponse: listTransform<ActivityEvent>,
      providesTags: ['Events'],
    }),
    summaries: builder.query<DailySummary[], { employeeId?: string; from?: string; to?: string }>({
      query: (params) => ({ url: '/activity/summary', params }),
      transformResponse: (response: Envelope<{ items: DailySummary[] }>) => response.data.items,
      providesTags: ['Summaries'],
    }),

    screenshots: builder.query<
      ListResult<Screenshot>,
      { employeeId?: string; date?: string; from?: string; to?: string; page?: number; pageSize?: number }
    >({
      query: (params) => ({ url: '/screenshots', params }),
      transformResponse: listTransform<Screenshot>,
      providesTags: ['Screenshots'],
    }),
    deleteScreenshot: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/screenshots/${id}`, method: 'DELETE' }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
      invalidatesTags: ['Screenshots'],
    }),

    analyticsOverview: builder.query<AnalyticsOverview, { from?: string; to?: string; teamId?: string; limit?: number }>({
      query: (params) => ({ url: '/analytics/overview', params }),
      transformResponse: (response: Envelope<AnalyticsOverview>) => response.data,
      providesTags: ['Analytics'],
    }),
    analyticsTrends: builder.query<SeriesPoint[], { from?: string; to?: string; teamId?: string; employeeId?: string }>({
      query: (params) => ({ url: '/analytics/trends', params }),
      transformResponse: (response: Envelope<{ items: SeriesPoint[] }>) => response.data.items,
      providesTags: ['Analytics'],
    }),
    analyticsApps: builder.query<SummaryApp[], { from?: string; to?: string; teamId?: string; limit?: number }>({
      query: (params) => ({ url: '/analytics/apps', params }),
      transformResponse: (response: Envelope<{ items: SummaryApp[] }>) => response.data.items,
      providesTags: ['Analytics'],
    }),
    analyticsSites: builder.query<SummarySite[], { from?: string; to?: string; teamId?: string; limit?: number }>({
      query: (params) => ({ url: '/analytics/websites', params }),
      transformResponse: (response: Envelope<{ items: SummarySite[] }>) => response.data.items,
      providesTags: ['Analytics'],
    }),
    analyticsEmployees: builder.query<LeaderboardRow[], { from?: string; to?: string; teamId?: string }>({
      query: (params) => ({ url: '/analytics/employees', params }),
      transformResponse: (response: Envelope<{ items: LeaderboardRow[] }>) => response.data.items,
      providesTags: ['Analytics'],
    }),
    liveDevices: builder.query<LiveDevice[], void>({
      query: () => '/analytics/live',
      transformResponse: (response: Envelope<{ devices: LiveDevice[] }>) => response.data.devices,
      providesTags: ['Live'],
    }),

    report: builder.query<
      { period: string; range: { from: string; to: string }; items: ReportRow[] },
      { period: string; from?: string; to?: string; teamId?: string; employeeId?: string }
    >({
      query: (params) => ({ url: '/reports/productivity', params }),
      transformResponse: (
        response: Envelope<{ period: string; range: { from: string; to: string }; items: ReportRow[] }>,
      ) => response.data,
      providesTags: ['Report'],
    }),

    company: builder.query<CompanyOverview, void>({
      query: () => '/company',
      transformResponse: (response: Envelope<CompanyOverview>) => response.data,
      providesTags: ['Company'],
    }),
    updateCompany: builder.mutation<Company, Partial<Company>>({
      query: (body) => ({ url: '/company', method: 'PATCH', body }),
      transformResponse: (response: Envelope<Company>) => response.data,
      invalidatesTags: ['Company', 'Timeline', 'Analytics'],
    }),

    products: builder.query<Product[], { status?: string; from?: string; to?: string }>({
      query: (params) => ({ url: '/products', params }),
      transformResponse: (response: Envelope<{ items: Product[] }>) => response.data.items,
      providesTags: ['Products'],
    }),
    createProduct: builder.mutation<Product, Partial<Product>>({
      query: (body) => ({ url: '/products', method: 'POST', body }),
      transformResponse: (response: Envelope<Product>) => response.data,
      invalidatesTags: ['Products', 'Company'],
    }),
    updateProduct: builder.mutation<Product, { id: string; body: Partial<Product> }>({
      query: ({ id, body }) => ({ url: `/products/${id}`, method: 'PATCH', body }),
      transformResponse: (response: Envelope<Product>) => response.data,
      invalidatesTags: ['Products'],
    }),
    archiveProduct: builder.mutation<{ ok: boolean }, string>({
      query: (id) => ({ url: `/products/${id}`, method: 'DELETE' }),
      transformResponse: (response: Envelope<{ ok: boolean }>) => response.data,
      invalidatesTags: ['Products', 'Company'],
    }),
    productUsage: builder.query<ProductUsage, { id: string; from?: string; to?: string }>({
      query: ({ id, from, to }) => ({ url: `/products/${id}/usage`, params: { from, to } }),
      transformResponse: (response: Envelope<ProductUsage>) => response.data,
      providesTags: ['ProductUsage'],
    }),

    settings: builder.query<Settings, void>({
      query: () => '/settings',
      transformResponse: (response: Envelope<Settings>) => response.data,
      providesTags: ['Settings'],
    }),
    updateSettings: builder.mutation<Settings, Partial<Settings>>({
      query: (body) => ({ url: '/settings', method: 'PATCH', body }),
      transformResponse: (response: Envelope<Settings>) => response.data,
      invalidatesTags: ['Settings', 'Analytics', 'Timeline'],
    }),
  }),
});

export const {
  useLoginMutation,
  useMeQuery,
  useChangePasswordMutation,
  useEmployeesQuery,
  useEmployeeQuery,
  useCreateEmployeeMutation,
  useUpdateEmployeeMutation,
  useDeactivateEmployeeMutation,
  useResetEmployeePasswordMutation,
  useTeamsQuery,
  useCreateTeamMutation,
  useUpdateTeamMutation,
  useDeleteTeamMutation,
  useTeamHistoryQuery,
  useTeamTrendQuery,
  useDevicesQuery,
  useUpdateDeviceMutation,
  useDeleteDeviceMutation,
  useTimelineQuery,
  useEventsQuery,
  useSummariesQuery,
  useScreenshotsQuery,
  useDeleteScreenshotMutation,
  useAnalyticsOverviewQuery,
  useAnalyticsTrendsQuery,
  useAnalyticsAppsQuery,
  useAnalyticsSitesQuery,
  useAnalyticsEmployeesQuery,
  useLiveDevicesQuery,
  useReportQuery,
  useCompanyQuery,
  useUpdateCompanyMutation,
  useProductsQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useArchiveProductMutation,
  useProductUsageQuery,
  useSettingsQuery,
  useUpdateSettingsMutation,
} = api;
