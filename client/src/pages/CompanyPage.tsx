import { FormEvent, useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import {
  useCompanyQuery,
  useCreateTeamMutation,
  useDeleteTeamMutation,
  useEmployeesQuery,
  useTeamsQuery,
  useUpdateCompanyMutation,
  useUpdateTeamMutation,
} from '../api/endpoints';
import { useAppDispatch } from '../app/hooks';
import { pushToast } from '../features/ui/uiSlice';
import { Card, CardHeader, EmptyState, LoadingBlock, Modal, ScoreBadge, StatCard } from '../components/ui';
import { formatDuration } from '../lib/format';
import type { Company, Team } from '../api/types';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface TeamForm {
  name: string;
  code: string;
  description: string;
  managerId: string;
  color: string;
  isActive: boolean;
}

const EMPTY_TEAM: TeamForm = {
  name: '',
  code: '',
  description: '',
  managerId: '',
  color: '#0f766e',
  isActive: true,
};

export default function CompanyPage() {
  const dispatch = useAppDispatch();
  const { data, isLoading, isError } = useCompanyQuery();
  const { data: teams } = useTeamsQuery();
  const { data: employees } = useEmployeesQuery({ status: 'active', pageSize: 200 });
  const [updateCompany, { isLoading: saving }] = useUpdateCompanyMutation();
  const [createTeam] = useCreateTeamMutation();
  const [updateTeam] = useUpdateTeamMutation();
  const [deleteTeam] = useDeleteTeamMutation();

  const [form, setForm] = useState<Partial<Company>>({});
  const [teamModal, setTeamModal] = useState<{ mode: 'create' | 'edit'; team: Team | null } | null>(null);
  const [teamForm, setTeamForm] = useState<TeamForm>(EMPTY_TEAM);

  useEffect(() => {
    if (data) setForm(data.company);
  }, [data]);

  if (isLoading) return <LoadingBlock label="Loading company…" />;
  if (isError || !data) return <EmptyState title="Company unavailable" description="The API could not be reached." />;

  const stats = data.stats;
  const managers = (employees?.items ?? []).filter((employee) => employee.role !== 'employee');

  const saveCompany = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await updateCompany(form).unwrap();
      dispatch(pushToast({ tone: 'success', message: 'Company profile saved' }));
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not save the profile';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const openTeam = (team: Team | null) => {
    setTeamForm(
      team
        ? {
            name: team.name,
            code: team.code,
            description: team.description,
            managerId: team.managerId ?? '',
            color: team.color,
            isActive: team.isActive,
          }
        : EMPTY_TEAM,
    );
    setTeamModal({ mode: team ? 'edit' : 'create', team });
  };

  const saveTeam = async (event: FormEvent) => {
    event.preventDefault();
    const body = {
      name: teamForm.name.trim(),
      code: teamForm.code.trim().toUpperCase(),
      description: teamForm.description.trim(),
      managerId: teamForm.managerId || null,
      color: teamForm.color,
      isActive: teamForm.isActive,
    };

    try {
      if (teamModal?.mode === 'edit' && teamModal.team) {
        await updateTeam({ id: teamModal.team.id, body }).unwrap();
        dispatch(pushToast({ tone: 'success', message: `${body.name} updated` }));
      } else {
        await createTeam(body).unwrap();
        dispatch(pushToast({ tone: 'success', message: `${body.name} created` }));
      }
      setTeamModal(null);
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not save the team';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const removeTeam = async (team: Team) => {
    try {
      await deleteTeam(team.id).unwrap();
      dispatch(pushToast({ tone: 'info', message: `${team.name} deleted` }));
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not delete the team';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const toggleWorkDay = (day: number) => {
    const current = form.workDays ?? [];
    const next = current.includes(day) ? current.filter((value) => value !== day) : [...current, day].sort();
    setForm({ ...form, workDays: next });
  };

  return (
    <>
      <div className="grid cols-4">
        <StatCard label="Employees" value={stats.employees} foot={`${stats.teams} teams`} accent="#0f766e" />
        <StatCard
          label="Devices online"
          value={`${stats.devicesOnline}/${stats.devicesTotal}`}
          foot="Registered laptops"
          accent="#0284c7"
        />
        <StatCard
          label="Today’s average score"
          value={stats.todayAvgScore === null ? '—' : `${stats.todayAvgScore}%`}
          foot={`${formatDuration(stats.todayActiveSec)} active today`}
          accent="#16a34a"
        />
        <StatCard label="Products" value={stats.products} foot="Active projects" accent="#7c3aed" />
      </div>

      <Card>
        <CardHeader title="Company profile" subtitle="Identity, working hours and contact details" />
        <form className="card-body stack" onSubmit={saveCompany}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Company name</span>
              <input
                className="input"
                value={form.name ?? ''}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Legal name</span>
              <input
                className="input"
                value={form.legalName ?? ''}
                onChange={(event) => setForm({ ...form, legalName: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Domain</span>
              <input
                className="input"
                value={form.domain ?? ''}
                onChange={(event) => setForm({ ...form, domain: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Timezone</span>
              <input
                className="input"
                value={form.timezone ?? ''}
                onChange={(event) => setForm({ ...form, timezone: event.target.value })}
                placeholder="Asia/Kolkata"
              />
              <span className="field-hint">IANA timezone used for day boundaries and working hours.</span>
            </label>
            <label className="field">
              <span className="field-label">Work start</span>
              <input
                className="input"
                type="time"
                value={form.workStart ?? '09:30'}
                onChange={(event) => setForm({ ...form, workStart: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Work end</span>
              <input
                className="input"
                type="time"
                value={form.workEnd ?? '18:30'}
                onChange={(event) => setForm({ ...form, workEnd: event.target.value })}
              />
            </label>
            <div className="field full">
              <span className="field-label">Working days</span>
              <div className="row wrap">
                {WEEKDAYS.map((label, day) => (
                  <button
                    key={label}
                    type="button"
                    className={`btn sm ${(form.workDays ?? []).includes(day) ? 'primary' : ''}`}
                    onClick={() => toggleWorkDay(day)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="field-hint">Untracked time inside the work window on these days is reported as offline.</span>
            </div>
            <label className="field">
              <span className="field-label">Contact email</span>
              <input
                className="input"
                value={form.contactEmail ?? ''}
                onChange={(event) => setForm({ ...form, contactEmail: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Address</span>
              <input
                className="input"
                value={form.address ?? ''}
                onChange={(event) => setForm({ ...form, address: event.target.value })}
              />
            </label>
            <label className="field full">
              <span className="field-label">About</span>
              <textarea
                className="input"
                rows={3}
                value={form.about ?? ''}
                onChange={(event) => setForm({ ...form, about: event.target.value })}
              />
            </label>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn primary" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader
          title="Teams"
          subtitle="Managers see only the teams they lead"
          actions={
            <button className="btn primary sm" onClick={() => openTeam(null)}>
              <Plus size={14} /> New team
            </button>
          }
        />
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Team</th>
                <th>Manager</th>
                <th className="num">Members</th>
                <th className="num">Today score</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {(teams ?? []).map((team) => (
                <tr key={team.id}>
                  <td>
                    <div className="row">
                      <span className="dot" style={{ background: team.color, width: 10, height: 10 }} />
                      <div>
                        <div className="person-name">
                          {team.name} <span className="muted">{team.code}</span>
                        </div>
                        <div className="person-sub">{team.description}</div>
                      </div>
                    </div>
                  </td>
                  <td>{team.managerName ?? '—'}</td>
                  <td className="num">{team.memberCount ?? 0}</td>
                  <td className="num">
                    <ScoreBadge score={team.todayScore ?? null} />
                  </td>
                  <td>
                    <div className="row" style={{ justifyContent: 'flex-end' }}>
                      <button className="btn sm icon" onClick={() => openTeam(team)} aria-label="Edit team">
                        <Pencil size={14} />
                      </button>
                      <button className="btn sm icon danger" onClick={() => removeTeam(team)} aria-label="Delete team">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Modal
        open={Boolean(teamModal)}
        title={teamModal?.mode === 'edit' ? `Edit ${teamModal.team?.name}` : 'New team'}
        onClose={() => setTeamModal(null)}
      >
        <form className="stack" onSubmit={saveTeam}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Name</span>
              <input
                className="input"
                value={teamForm.name}
                onChange={(event) => setTeamForm({ ...teamForm, name: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Code</span>
              <input
                className="input"
                maxLength={12}
                value={teamForm.code}
                onChange={(event) => setTeamForm({ ...teamForm, code: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Manager</span>
              <select
                className="select"
                value={teamForm.managerId}
                onChange={(event) => setTeamForm({ ...teamForm, managerId: event.target.value })}
              >
                <option value="">Unassigned</option>
                {managers.map((manager) => (
                  <option key={manager.id} value={manager.id}>
                    {manager.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Colour</span>
              <input
                className="input"
                type="color"
                value={teamForm.color}
                onChange={(event) => setTeamForm({ ...teamForm, color: event.target.value })}
              />
            </label>
            <label className="field full">
              <span className="field-label">Description</span>
              <input
                className="input"
                value={teamForm.description}
                onChange={(event) => setTeamForm({ ...teamForm, description: event.target.value })}
              />
            </label>
            <label className="field full row">
              <input
                type="checkbox"
                checked={teamForm.isActive}
                onChange={(event) => setTeamForm({ ...teamForm, isActive: event.target.checked })}
              />
              <span>Team is active</span>
            </label>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" type="button" onClick={() => setTeamModal(null)}>
              Cancel
            </button>
            <button className="btn primary" type="submit">
              {teamModal?.mode === 'edit' ? 'Save team' : 'Create team'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
