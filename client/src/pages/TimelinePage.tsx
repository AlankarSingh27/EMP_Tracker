import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, MoreHorizontal, Trash2 } from 'lucide-react';
import {
  useDeleteScreenshotMutation,
  useEmployeesQuery,
  useScreenshotsQuery,
  useTimelineQuery,
} from '../api/endpoints';
import { screenshotSrc } from '../api/baseApi';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { pushToast } from '../features/ui/uiSlice';
import { useTopbarActions } from '../components/AppShell';
import { AppIcon } from '../components/AppIcon';
import { BarList, ScoreRing } from '../components/charts';
import { Badge, Card, CardHeader, EmptyState, LoadingBlock, Modal, StateTag } from '../components/ui';
import {
  addDaysIso,
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  formatClock,
  formatDuration,
  formatShortDate,
  STATE_COLOR,
  STATE_LABEL,
  todayIso,
} from '../lib/format';
import type { Screenshot, TimelineHour, TimelineSegment } from '../api/types';

export default function TimelinePage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const [params, setParams] = useSearchParams();
  const [hourDetail, setHourDetail] = useState<TimelineHour | null>(null);
  const [shot, setShot] = useState<Screenshot | null>(null);

  const date = params.get('date') ?? todayIso();
  const { data: employees } = useEmployeesQuery({ status: 'active', pageSize: 200 });
  const list = employees?.items ?? [];
  const selectedId = params.get('employeeId') ?? (user?.role === 'employee' ? user.id : (list[0]?.id ?? ''));

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    setParams(next, { replace: true });
  };

  const { data, isLoading, isError } = useTimelineQuery(
    { employeeId: selectedId, date },
    { skip: !selectedId },
  );
  const { data: shots } = useScreenshotsQuery({ employeeId: selectedId, date, pageSize: 24 }, { skip: !selectedId });
  const [deleteScreenshot, { isLoading: deleting }] = useDeleteScreenshotMutation();

  useTopbarActions(
    () => (
      <>
        {user?.role === 'employee' ? (
          <span className="chip">
            {user.name} · {user.teamName ?? user.department}
          </span>
        ) : (
          <select
            className="select"
            style={{ width: 260 }}
            value={selectedId}
            onChange={(event) => setParam('employeeId', event.target.value)}
            aria-label="Employee"
          >
            {list.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name} - {employee.teamName ?? employee.department}
              </option>
            ))}
          </select>
        )}
        <div className="row" style={{ gap: 6 }}>
          <button className="btn sm icon" onClick={() => setParam('date', addDaysIso(date, -1))} aria-label="Previous day">
            <ChevronLeft size={15} />
          </button>
          <input
            className="input"
            type="date"
            style={{ width: 168 }}
            value={date}
            max={todayIso()}
            onChange={(event) => event.target.value && setParam('date', event.target.value)}
            aria-label="Date"
          />
          <button
            className="btn sm icon"
            disabled={date >= todayIso()}
            onClick={() => setParam('date', addDaysIso(date, 1))}
            aria-label="Next day"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </>
    ),
    [selectedId, date, list, user?.id, user?.role],
  );

  if (!selectedId) return <LoadingBlock label="Loading employees…" />;
  if (isLoading) return <LoadingBlock label="Building the day timeline…" />;
  if (isError || !data) {
    return (
      <EmptyState
        title="Timeline unavailable"
        description="You may not have access to this employee, or the day has no stored activity."
      />
    );
  }

  const { summary, hours } = data;
  const timezone = data.timezone;
  const canDelete = user?.role === 'admin';

  const removeShot = async (id: string) => {
    try {
      await deleteScreenshot(id).unwrap();
      setShot(null);
      dispatch(pushToast({ tone: 'success', message: 'Screenshot deleted' }));
    } catch {
      dispatch(pushToast({ tone: 'error', message: 'Could not delete the screenshot' }));
    }
  };

  return (
    <>
      <div className="grid sidebar-right">
        <Card>
          <CardHeader
            title={`${formatShortDate(date)} · ${data.employee.name}`}
            subtitle={`Work window ${formatClock(data.workWindow.startAt, timezone)} – ${formatClock(
              data.workWindow.endAt,
              timezone,
            )} (${timezone})`}
          />
          <div className="card-body">
            {hours.length === 0 ? (
              <EmptyState
                title="No activity recorded"
                description="This employee has no tracked time on the selected day."
              />
            ) : (
              <div className="timeline">
                {hours.map((hour) => (
                  <div className="timeline-row" key={hour.hour}>
                    <div className="timeline-hour">{hour.label}</div>
                    <div className="timeline-axis">
                      <span className="timeline-dot" style={{ background: STATE_COLOR[hour.dominantState] }} />
                    </div>
                    <div className="timeline-card">
                      <div className="timeline-bar">
                        {hour.segments.map((segment: TimelineSegment) => (
                          <button
                            key={segment.startAt}
                            type="button"
                            className="timeline-segment"
                            style={{
                              width: `${(segment.durationSec / 3600) * 100}%`,
                              background: STATE_COLOR[segment.state],
                              border: 0,
                              padding: 0,
                              cursor: 'pointer',
                            }}
                            title={`${segment.appName || STATE_LABEL[segment.state]} · ${formatDuration(segment.durationSec)}`}
                            onClick={() => setHourDetail(hour)}
                          />
                        ))}
                      </div>
                      <div className="timeline-meta">
                        <StateTag state={hour.dominantState} />
                        {hour.apps.slice(0, 4).map((app) => (
                          <span className="chip" key={app.appName}>
                            <AppIcon appName={app.appName} size="sm" />
                            {app.appName}
                            <span className="muted tabular">{formatDuration(app.durationSec)}</span>
                          </span>
                        ))}
                        <span className="topbar-spacer" />
                        {hour.screenshotCount > 0 ? (
                          <span className="muted row" style={{ gap: 5 }}>
                            <Camera size={13} /> {hour.screenshotCount}
                          </span>
                        ) : null}
                        <button
                          className="btn ghost sm icon"
                          onClick={() => setHourDetail(hour)}
                          aria-label={`Details for ${hour.label}`}
                        >
                          <MoreHorizontal size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        <div className="stack">
          <Card>
            <CardHeader title={`${data.employee.name} - Day Summary`} subtitle={data.employee.designation} />
            <div className="card-body stack">
              <div className="summary-list">
                <div className="summary-item">
                  <div className="label">Total Active</div>
                  <div className="value">{formatDuration(summary.activeSec)}</div>
                </div>
                <div className="summary-item">
                  <div className="label">Total Idle</div>
                  <div className="value">{formatDuration(summary.idleSec)}</div>
                </div>
                <div className="summary-item">
                  <div className="label">Total Break</div>
                  <div className="value">{formatDuration(summary.breakSec)}</div>
                </div>
                <div className="summary-item">
                  <div className="label">Distracted</div>
                  <div className="value">{formatDuration(summary.distractedSec)}</div>
                </div>
              </div>

              <div className="row" style={{ justifyContent: 'center' }}>
                <ScoreRing value={summary.productivityScore} />
              </div>

              <div className="grid cols-2" style={{ gap: 10 }}>
                <div className="chip">First activity {formatClock(summary.firstActivityAt, timezone)}</div>
                <div className="chip">Last activity {formatClock(summary.lastActivityAt, timezone)}</div>
                <div className="chip">Longest focus {formatDuration(summary.longestFocusSec)}</div>
                <div className="chip">App switches {summary.appSwitches}</div>
              </div>

              <div>
                <div className="field-label" style={{ marginBottom: 10 }}>
                  Top Apps
                </div>
                <BarList
                  items={summary.topApps.slice(0, 6).map((app) => ({
                    key: app.appName,
                    label: app.appName,
                    value: formatDuration(app.durationSec),
                    percent: app.percent,
                    color: CATEGORY_COLOR[app.category],
                    icon: <AppIcon appName={app.appName} size="sm" />,
                  }))}
                />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Screenshots" subtitle={`${shots?.total ?? 0} captured on this day`} />
            <div className="card-body">
              {!shots || shots.items.length === 0 ? (
                <div className="muted">No screenshots for this day.</div>
              ) : (
                <div className="shot-grid">
                  {shots.items.map((item) => (
                    <div className="shot" key={item.id} onClick={() => setShot(item)}>
                      <img src={screenshotSrc(item)} alt={item.windowTitle || item.appName} loading="lazy" />
                      <div className="shot-meta">
                        <div className="row between">
                          <span className="strong">{item.appName || 'Unknown app'}</span>
                          <span className="muted tabular">{formatClock(item.capturedAt, timezone)}</span>
                        </div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          {item.windowTitle}
                        </div>
                        <div className="row">
                          <StateTag state={item.state} />
                          {item.source === 'seed' ? <Badge tone="muted">Demo data</Badge> : null}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      <Modal
        open={Boolean(hourDetail)}
        title={hourDetail ? `${hourDetail.label} — ${formatShortDate(date)}` : ''}
        onClose={() => setHourDetail(null)}
      >
        {hourDetail ? (
          <div className="stack sm">
            {hourDetail.segments.length === 0 ? (
              <div className="muted">No tracked time in this hour.</div>
            ) : (
              hourDetail.segments.map((segment) => (
                <div className="feed-item" key={segment.startAt}>
                  <StateTag state={segment.state} />
                  <div style={{ flex: 1 }}>
                    <div className="strong">{segment.appName || STATE_LABEL[segment.state]}</div>
                    <div className="muted">
                      {formatClock(segment.startAt, timezone)} – {formatClock(segment.endAt, timezone)} ·{' '}
                      {CATEGORY_LABEL[segment.category]}
                    </div>
                  </div>
                  <span className="tabular strong">{formatDuration(segment.durationSec)}</span>
                </div>
              ))
            )}
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(shot)}
        title={shot ? `${shot.appName || 'Screenshot'} — ${formatClock(shot.capturedAt, timezone)}` : ''}
        onClose={() => setShot(null)}
        wide
        footer={
          shot && canDelete ? (
            <button className="btn danger" disabled={deleting} onClick={() => removeShot(shot.id)}>
              <Trash2 size={15} /> Delete screenshot
            </button>
          ) : null
        }
      >
        {shot ? (
          <div className="shot-viewer stack sm">
            <img src={screenshotSrc(shot)} alt={shot.windowTitle || shot.appName} />
            <div className="row wrap">
              <StateTag state={shot.state} />
              <span className="chip">{shot.windowTitle || 'No window title'}</span>
              <span className="chip">
                {shot.width}×{shot.height}
              </span>
              {shot.source === 'seed' ? <Badge tone="muted">Demo data</Badge> : null}
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}
