import { Link } from 'react-router-dom';
import { Activity, Camera, Clock, Laptop, Users } from 'lucide-react';
import { useAnalyticsOverviewQuery, useLiveDevicesQuery } from '../api/endpoints';
import { useAppSelector } from '../app/hooks';
import { BarList, ScoreRing, TrendChart } from '../components/charts';
import { AppIcon } from '../components/AppIcon';
import { Avatar, Card, CardHeader, EmptyState, LoadingBlock, ScoreBadge, StatCard } from '../components/ui';
import {
  CATEGORY_COLOR,
  DEVICE_STATUS_COLOR,
  daysAgoIso,
  formatDuration,
  formatShortDate,
  relativeTime,
  todayIso,
} from '../lib/format';

export default function DashboardPage() {
  const user = useAppSelector((state) => state.auth.user);
  const feed = useAppSelector((state) => state.realtime.feed);
  const liveDevices = useAppSelector((state) => state.realtime.devices);

  const to = todayIso();
  const from = daysAgoIso(13);
  const { data, isLoading, isError } = useAnalyticsOverviewQuery({ from, to, limit: 8 });
  const { data: devices } = useLiveDevicesQuery();

  if (isLoading) return <LoadingBlock label="Loading dashboard…" />;
  if (isError || !data) {
    return <EmptyState title="Dashboard unavailable" description="The analytics service could not be reached." />;
  }

  const kpis = data.kpis;
  const series = data.series.map((point) => ({
    label: formatShortDate(point.date),
    value: point.productivityScore,
    tooltip: `${formatDuration(point.trackedSec)} tracked · ${point.employees} employee${point.employees === 1 ? '' : 's'}`,
  }));

  const deviceRows = (devices ?? []).map((device) => {
    const live = liveDevices[device.employeeId];
    return live ? { ...device, status: live.status, lastApp: live.lastApp || device.lastApp } : device;
  });

  const online = deviceRows.filter((device) => device.status === 'online').length;

  return (
    <>
      <div className="grid cols-4">
        <StatCard
          label={user?.role === 'employee' ? 'My tracked time' : 'Tracked time (14 days)'}
          value={formatDuration(kpis.trackedSec)}
          foot={`${kpis.employeesWithActivity} of ${kpis.employees} people with activity`}
          icon={<Clock size={18} />}
          accent="#0f766e"
        />
        <StatCard
          label="Average productivity"
          value={kpis.avgProductivityScore === null ? '—' : `${kpis.avgProductivityScore}%`}
          foot={`${formatDuration(kpis.idleSec)} idle · ${formatDuration(kpis.distractedSec)} distracted`}
          icon={<Activity size={18} />}
          accent="#16a34a"
        />
        <StatCard
          label="Agents online"
          value={`${online}/${deviceRows.length}`}
          foot={`${kpis.devicesIdle} idle · ${kpis.devicesOffline} offline`}
          icon={<Laptop size={18} />}
          accent="#0284c7"
        />
        <StatCard
          label="Screenshots captured"
          value={kpis.screenshots}
          foot={`${kpis.events} activity events ingested`}
          icon={<Camera size={18} />}
          accent="#7c3aed"
        />
      </div>

      <div className="grid sidebar-right">
        <div className="stack">
          <Card>
            <CardHeader
              title="Productivity trend"
              subtitle={`Daily average score · ${formatShortDate(from)} – ${formatShortDate(to)}`}
            />
            <div className="card-body">
              <TrendChart data={series} />
            </div>
          </Card>

          <Card>
            <CardHeader title="Top applications" subtitle="Most used apps across the selected range" />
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
        </div>

        <div className="stack">
          <Card>
            <CardHeader title="Live agent status" subtitle="Heartbeat from every registered laptop" />
            <div className="card-body tight">
              {deviceRows.length === 0 ? (
                <EmptyState title="No devices yet" description="Install the desktop agent to register a laptop." />
              ) : (
                <div className="stack sm">
                  {deviceRows.slice(0, 8).map((device) => (
                    <div className="row between" key={device.deviceId}>
                      <div className="person">
                        <Avatar name={device.employeeName} color={device.employeeId === user?.id ? user.avatarColor : undefined} />
                        <div style={{ minWidth: 0 }}>
                          <div className="person-name">{device.employeeName}</div>
                          <div className="person-sub">
                            {device.lastApp || 'No foreground app'} · {relativeTime(device.lastHeartbeatAt)}
                          </div>
                        </div>
                      </div>
                      <span className="row" style={{ gap: 6 }}>
                        <span className="dot" style={{ background: DEVICE_STATUS_COLOR[device.status] }} />
                        <span style={{ fontSize: 12, textTransform: 'capitalize' }}>{device.status}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title="Realtime feed" subtitle="Events streamed over Socket.IO" />
            <div className="card-body tight">
              {feed.length === 0 ? (
                <div className="muted">Nothing yet — the feed fills as agents report activity.</div>
              ) : (
                <div className="feed">
                  {feed.map((item) => (
                    <div className="feed-item" key={item.id}>
                      <span className="dot" style={{ background: '#0f766e', marginTop: 6 }} />
                      <div style={{ flex: 1 }}>
                        <div>{item.message}</div>
                        <div className="feed-time">{relativeTime(item.at)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Employee productivity"
          subtitle="Ranked by average score over the selected range"
          actions={
            <Link className="btn sm" to="/employees">
              <Users size={14} /> All employees
            </Link>
          }
        />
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
                <th className="num">Focus streak</th>
                <th className="num">App switches</th>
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
                  <td className="num">{formatDuration(row.longestFocusSec)}</td>
                  <td className="num">{row.appSwitches}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {user?.role === 'employee' ? (
        <Card>
          <CardHeader title="Your day at a glance" subtitle="Score for the selected range" />
          <div className="card-body row" style={{ gap: 28 }}>
            <ScoreRing value={kpis.avgProductivityScore} />
            <div className="stack sm">
              <div className="summary-item">
                <div className="label">Active</div>
                <div className="value">{formatDuration(kpis.activeSec)}</div>
              </div>
              <div className="summary-item">
                <div className="label">Distracted</div>
                <div className="value">{formatDuration(kpis.distractedSec)}</div>
              </div>
            </div>
          </div>
        </Card>
      ) : null}
    </>
  );
}
