import { useState } from 'react';
import { Download } from 'lucide-react';
import { useAnalyticsOverviewQuery, useReportQuery, useTeamsQuery } from '../api/endpoints';
import { tokenStore } from '../api/baseApi';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { pushToast } from '../features/ui/uiSlice';
import { AppIcon } from '../components/AppIcon';
import { BarList, CategorySplit, TrendChart } from '../components/charts';
import { Avatar, Card, CardHeader, EmptyState, LoadingBlock, ScoreBadge, Segmented, StatCard } from '../components/ui';
import { CATEGORY_COLOR, daysAgoIso, formatDuration, formatShortDate, todayIso } from '../lib/format';

type RangeKey = '7' | '14' | '30';
type Period = 'daily' | 'weekly' | 'monthly';

const API_BASE = import.meta.env.VITE_API_URL ?? '/api/v1';

export default function AnalyticsPage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const [range, setRange] = useState<RangeKey>('14');
  const [teamId, setTeamId] = useState('');
  const [period, setPeriod] = useState<Period>('daily');
  const [downloading, setDownloading] = useState(false);

  const to = todayIso();
  const from = daysAgoIso(Number(range) - 1);
  const scopedTeam = teamId || undefined;

  const { data, isLoading, isError } = useAnalyticsOverviewQuery({ from, to, teamId: scopedTeam, limit: 10 });
  const { data: report } = useReportQuery({ period, from, to, teamId: scopedTeam });
  const { data: teams } = useTeamsQuery();

  const exportCsv = async () => {
    setDownloading(true);
    try {
      const params = new URLSearchParams({ period, from, to, format: 'csv' });
      if (teamId) params.set('teamId', teamId);
      const response = await fetch(`${API_BASE}/reports/productivity?${params.toString()}`, {
        headers: { authorization: `Bearer ${tokenStore.access ?? ''}` },
      });
      if (!response.ok) throw new Error('export failed');

      const blob = await response.blob();
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `productivity-${period}-${from}_to_${to}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
    } catch {
      dispatch(pushToast({ tone: 'error', message: 'Could not export the report' }));
    } finally {
      setDownloading(false);
    }
  };

  if (isLoading) return <LoadingBlock label="Crunching the range…" />;
  if (isError || !data) {
    return <EmptyState title="Analytics unavailable" description="The analytics service could not be reached." />;
  }

  const kpis = data.kpis;
  const series = data.series.map((point) => ({
    label: formatShortDate(point.date),
    value: point.productivityScore,
    tooltip: `${formatDuration(point.trackedSec)} tracked · ${point.employees} employee${point.employees === 1 ? '' : 's'}`,
  }));

  return (
    <>
      <div className="toolbar">
        <Segmented<RangeKey>
          value={range}
          onChange={setRange}
          options={[
            { value: '7', label: '7 days' },
            { value: '14', label: '14 days' },
            { value: '30', label: '30 days' },
          ]}
        />
        {user?.role !== 'employee' ? (
          <select
            className="select"
            style={{ width: 220 }}
            value={teamId}
            onChange={(event) => setTeamId(event.target.value)}
            aria-label="Team"
          >
            <option value="">All teams</option>
            {(teams ?? []).map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>
        ) : null}
        <span className="topbar-spacer" />
        <span className="muted">
          {formatShortDate(from)} – {formatShortDate(to)}
        </span>
      </div>

      <div className="grid cols-4">
        <StatCard
          label="Average productivity"
          value={kpis.avgProductivityScore === null ? '—' : `${kpis.avgProductivityScore}%`}
          foot={`${kpis.employeesWithActivity} employees with activity`}
          accent="#16a34a"
        />
        <StatCard label="Tracked time" value={formatDuration(kpis.trackedSec)} foot="Active + distracted" accent="#0f766e" />
        <StatCard
          label="Distracted"
          value={formatDuration(kpis.distractedSec)}
          foot={`${formatDuration(kpis.trackedSec)} tracked in total`}
          accent="#ef4444"
        />
        <StatCard
          label="Idle + break"
          value={formatDuration(kpis.idleSec + kpis.breakSec)}
          foot={`${kpis.screenshots} screenshots · ${kpis.events} events`}
          accent="#f59e0b"
        />
      </div>

      <Card>
        <CardHeader title="Productivity trend" subtitle="Average score per day" />
        <div className="card-body">
          <TrendChart data={series} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Time by category" subtitle="How tracked time splits across classifications" />
        <div className="card-body">
          <CategorySplit categories={data.categories} />
        </div>
      </Card>

      <div className="grid cols-2">
        <Card>
          <CardHeader title="Top applications" />
          <div className="card-body">
            <BarList
              items={data.topApps.map((app) => ({
                key: app.appName,
                label: app.appName,
                value: formatDuration(app.durationSec),
                percent: app.percent,
                color: CATEGORY_COLOR[app.category],
                icon: <AppIcon appName={app.appName} size="sm" />,
              }))}
            />
          </div>
        </Card>

        <Card>
          <CardHeader title="Top websites" />
          <div className="card-body">
            <BarList
              items={data.topSites.map((site) => ({
                key: site.domain,
                label: site.domain,
                value: formatDuration(site.durationSec),
                percent:
                  kpis.trackedSec > 0 ? Math.round((site.durationSec / kpis.trackedSec) * 1000) / 10 : 0,
                color: CATEGORY_COLOR[site.category],
              }))}
            />
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title="Employee leaderboard" subtitle="Sorted by average productivity score" />
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Team</th>
                <th className="num">Score</th>
                <th className="num">Active</th>
                <th className="num">Distracted</th>
                <th className="num">Idle</th>
                <th className="num">Break</th>
                <th className="num">Longest focus</th>
                <th className="num">Screenshots</th>
              </tr>
            </thead>
            <tbody>
              {data.leaderboard.map((row) => (
                <tr key={row.employeeId}>
                  <td>
                    <div className="person">
                      <Avatar name={row.name} color={row.avatarColor} />
                      <div>
                        <div className="person-name">{row.name}</div>
                        <div className="person-sub">{row.designation}</div>
                      </div>
                    </div>
                  </td>
                  <td>{row.teamName ?? '—'}</td>
                  <td className="num">
                    <ScoreBadge score={row.productivityScore} />
                  </td>
                  <td className="num">{formatDuration(row.activeSec)}</td>
                  <td className="num">{formatDuration(row.distractedSec)}</td>
                  <td className="num">{formatDuration(row.idleSec)}</td>
                  <td className="num">{formatDuration(row.breakSec)}</td>
                  <td className="num">{formatDuration(row.longestFocusSec)}</td>
                  <td className="num">{row.screenshotCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Productivity report"
          subtitle={`${period} rollup · ${report?.items.length ?? 0} rows`}
          actions={
            <div className="row">
              <Segmented<Period>
                value={period}
                onChange={setPeriod}
                options={[
                  { value: 'daily', label: 'Daily' },
                  { value: 'weekly', label: 'Weekly' },
                  { value: 'monthly', label: 'Monthly' },
                ]}
              />
              <button className="btn primary sm" onClick={exportCsv} disabled={downloading}>
                <Download size={14} /> {downloading ? 'Exporting…' : 'Export CSV'}
              </button>
            </div>
          }
        />
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Period</th>
                <th>Employee</th>
                <th>Team</th>
                <th className="num">Score</th>
                <th className="num">Active</th>
                <th className="num">Distracted</th>
                <th className="num">Idle</th>
                <th className="num">Break</th>
                <th className="num">Screenshots</th>
                <th className="num">Days</th>
              </tr>
            </thead>
            <tbody>
              {(report?.items ?? []).slice(0, 40).map((row) => (
                <tr key={`${row.period}-${row.employeeId}`}>
                  <td className="tabular">{row.period}</td>
                  <td>{row.employeeName}</td>
                  <td>{row.teamName ?? '—'}</td>
                  <td className="num">
                    <ScoreBadge score={row.productivityScore} />
                  </td>
                  <td className="num">{formatDuration(row.activeSec)}</td>
                  <td className="num">{formatDuration(row.distractedSec)}</td>
                  <td className="num">{formatDuration(row.idleSec)}</td>
                  <td className="num">{formatDuration(row.breakSec)}</td>
                  <td className="num">{row.screenshots}</td>
                  <td className="num">{row.days}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
