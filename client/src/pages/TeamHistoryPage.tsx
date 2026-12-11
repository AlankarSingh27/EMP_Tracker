import { useState } from 'react';
import { useTeamHistoryQuery, useTeamTrendQuery, useTeamsQuery } from '../api/endpoints';
import { TrendChart } from '../components/charts';
import { Badge, Card, CardHeader, EmptyState, LoadingBlock } from '../components/ui';
import { daysAgoIso, formatDateTime, formatDuration, formatShortDate, todayIso } from '../lib/format';

const TYPE_LABEL: Record<string, string> = {
  team_created: 'Team created',
  member_added: 'Member added',
  member_removed: 'Member removed',
  manager_changed: 'Manager changed',
  team_renamed: 'Team renamed',
};

export default function TeamHistoryPage() {
  const { data: teams, isLoading } = useTeamsQuery();
  const [teamId, setTeamId] = useState('');
  const selected = teamId || teams?.[0]?.id || '';
  const to = todayIso();
  const from = daysAgoIso(13);

  const history = useTeamHistoryQuery({ teamId: selected, limit: 60 }, { skip: !selected });
  const trend = useTeamTrendQuery({ teamId: selected, from, to }, { skip: !selected });

  if (isLoading) return <LoadingBlock label="Loading teams…" />;
  if (!teams || teams.length === 0) return <EmptyState title="No teams yet" description="Create a team from Company." />;

  const team = teams.find((item) => item.id === selected);

  return (
    <>
      <div className="toolbar">
        <select
          className="select"
          style={{ width: 260 }}
          value={selected}
          onChange={(event) => setTeamId(event.target.value)}
          aria-label="Team"
        >
          {teams.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} ({item.code})
            </option>
          ))}
        </select>
        {team ? (
          <span className="muted">
            {team.memberCount ?? 0} members · manager {team.managerName ?? 'unassigned'}
          </span>
        ) : null}
      </div>

      <Card>
        <CardHeader
          title={`${team?.name ?? 'Team'} productivity trend`}
          subtitle={`Average score per day · ${formatShortDate(from)} – ${formatShortDate(to)}`}
        />
        <div className="card-body">
          {trend.isLoading ? (
            <LoadingBlock label="Loading trend…" />
          ) : (
            <TrendChart
              data={(trend.data ?? []).map((point) => ({
                label: formatShortDate(point.date),
                value: point.productivityScore,
                tooltip: `${formatDuration(point.activeSec)} active · ${point.members} members`,
              }))}
            />
          )}
        </div>
      </Card>

      <Card>
        <CardHeader title="Change history" subtitle="Every membership and manager change for this team" />
        <div className="card-body tight">
          {history.isLoading ? (
            <LoadingBlock label="Loading history…" />
          ) : (history.data ?? []).length === 0 ? (
            <div className="muted">No history entries yet.</div>
          ) : (
            <div className="stack sm">
              {(history.data ?? []).map((entry) => (
                <div className="feed-item" key={entry.id}>
                  <Badge tone="info">{TYPE_LABEL[entry.type] ?? entry.type}</Badge>
                  <div style={{ flex: 1 }}>
                    <div>{entry.note}</div>
                    <div className="feed-time">
                      {formatDateTime(entry.at)}
                      {entry.actorName ? ` · by ${entry.actorName}` : ''}
                      {entry.targetName ? ` · ${entry.targetName}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Card>
    </>
  );
}
