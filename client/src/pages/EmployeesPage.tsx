import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Pencil, Plus, Search, UserX } from 'lucide-react';
import {
  useCreateEmployeeMutation,
  useDeactivateEmployeeMutation,
  useEmployeesQuery,
  useResetEmployeePasswordMutation,
  useTeamsQuery,
  useUpdateEmployeeMutation,
} from '../api/endpoints';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { pushToast } from '../features/ui/uiSlice';
import { Avatar, Badge, Card, EmptyState, LoadingBlock, Modal, Pagination, ScoreBadge } from '../components/ui';
import { DEVICE_STATUS_COLOR, formatDuration, relativeTime } from '../lib/format';
import type { EmployeeRow, Role } from '../api/types';

interface EmployeeForm {
  name: string;
  email: string;
  password: string;
  role: Role;
  employeeCode: string;
  designation: string;
  department: string;
  teamId: string;
  avatarColor: string;
}

const EMPTY_FORM: EmployeeForm = {
  name: '',
  email: '',
  password: '',
  role: 'employee',
  employeeCode: '',
  designation: '',
  department: '',
  teamId: '',
  avatarColor: '#0f766e',
};

export default function EmployeesPage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin';

  const [search, setSearch] = useState('');
  const [teamId, setTeamId] = useState('');
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('active');
  const [page, setPage] = useState(1);

  const [editing, setEditing] = useState<EmployeeRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<EmployeeForm>(EMPTY_FORM);
  const [resetTarget, setResetTarget] = useState<EmployeeRow | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const { data, isLoading, isError } = useEmployeesQuery({
    search: search.trim() || undefined,
    teamId: teamId || undefined,
    role: role || undefined,
    status: status || undefined,
    page,
    pageSize: 12,
  });
  const { data: teams } = useTeamsQuery();
  const [createEmployee, { isLoading: saving }] = useCreateEmployeeMutation();
  const [updateEmployee, { isLoading: updating }] = useUpdateEmployeeMutation();
  const [deactivateEmployee] = useDeactivateEmployeeMutation();
  const [resetPassword, { isLoading: resetting }] = useResetEmployeePasswordMutation();

  const openCreate = () => {
    setForm({ ...EMPTY_FORM, employeeCode: `EMP-${Math.floor(1000 + Math.random() * 9000)}` });
    setEditing(null);
    setCreating(true);
  };

  const openEdit = (employee: EmployeeRow) => {
    setForm({
      name: employee.name,
      email: employee.email,
      password: '',
      role: employee.role,
      employeeCode: employee.employeeCode,
      designation: employee.designation,
      department: employee.department,
      teamId: employee.teamId ?? '',
      avatarColor: employee.avatarColor,
    });
    setCreating(false);
    setEditing(employee);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const body = {
      name: form.name.trim(),
      email: form.email.trim(),
      role: form.role,
      employeeCode: form.employeeCode.trim(),
      designation: form.designation.trim(),
      department: form.department.trim(),
      teamId: form.teamId || null,
      avatarColor: form.avatarColor,
    };

    try {
      if (editing) {
        await updateEmployee({ id: editing.id, body }).unwrap();
        dispatch(pushToast({ tone: 'success', message: `${body.name} updated` }));
      } else {
        await createEmployee({ ...body, password: form.password }).unwrap();
        dispatch(pushToast({ tone: 'success', message: `${body.name} added` }));
      }
      setCreating(false);
      setEditing(null);
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not save the employee';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const deactivate = async (employee: EmployeeRow) => {
    try {
      await deactivateEmployee(employee.id).unwrap();
      dispatch(pushToast({ tone: 'info', message: `${employee.name} deactivated` }));
    } catch {
      dispatch(pushToast({ tone: 'error', message: 'Could not deactivate the employee' }));
    }
  };

  const submitReset = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetTarget) return;
    try {
      await resetPassword({ id: resetTarget.id, newPassword }).unwrap();
      dispatch(pushToast({ tone: 'success', message: `Password reset for ${resetTarget.name}` }));
      setResetTarget(null);
      setNewPassword('');
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not reset the password';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const items = data?.items ?? [];

  return (
    <>
      <Card>
        <div className="card-body tight">
          <div className="toolbar">
            <div className="grow" style={{ position: 'relative' }}>
              <Search
                size={15}
                style={{ position: 'absolute', left: 12, top: 11, color: '#7b8a98' }}
                aria-hidden
              />
              <input
                className="input"
                style={{ paddingLeft: 34 }}
                placeholder="Search name, email or code"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
              />
            </div>

            <select
              className="select"
              style={{ width: 190 }}
              value={teamId}
              onChange={(event) => {
                setTeamId(event.target.value);
                setPage(1);
              }}
              aria-label="Team"
            >
              <option value="">All teams</option>
              {(teams ?? []).map((team) => (
                <option key={team.id} value={team.id}>
                  {team.name}
                </option>
              ))}
            </select>

            <select
              className="select"
              style={{ width: 150 }}
              value={role}
              onChange={(event) => {
                setRole(event.target.value);
                setPage(1);
              }}
              aria-label="Role"
            >
              <option value="">All roles</option>
              <option value="admin">Admin</option>
              <option value="manager">Manager</option>
              <option value="employee">Employee</option>
            </select>

            <select
              className="select"
              style={{ width: 150 }}
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              aria-label="Status"
            >
              <option value="">Any status</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>

            {isAdmin ? (
              <button className="btn primary" onClick={openCreate}>
                <Plus size={15} /> Add employee
              </button>
            ) : null}
          </div>
        </div>

        {isLoading ? (
          <LoadingBlock label="Loading employees…" />
        ) : isError ? (
          <EmptyState title="Employees unavailable" description="The API could not be reached." />
        ) : items.length === 0 ? (
          <EmptyState title="No employees match" description="Try a different search or filter." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Employee</th>
                  <th>Team</th>
                  <th>Device</th>
                  <th className="num">Today score</th>
                  <th className="num">Active</th>
                  <th className="num">Idle</th>
                  <th className="num">Screenshots</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((employee) => (
                  <tr key={employee.id}>
                    <td>
                      <div className="person">
                        <Avatar name={employee.name} color={employee.avatarColor} />
                        <div>
                          <div className="person-name">
                            {employee.name}{' '}
                            {employee.status === 'disabled' ? <Badge tone="muted">Disabled</Badge> : null}
                          </div>
                          <div className="person-sub">
                            {employee.designation || employee.role} · {employee.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>{employee.teamName ?? '—'}</td>
                    <td>
                      {employee.device ? (
                        <div>
                          <div className="row" style={{ gap: 6 }}>
                            <span className="dot" style={{ background: DEVICE_STATUS_COLOR[employee.device.status] }} />
                            <span style={{ textTransform: 'capitalize' }}>{employee.device.status}</span>
                          </div>
                          <div className="person-sub">
                            {employee.device.hostname} · {relativeTime(employee.device.lastHeartbeatAt)}
                          </div>
                        </div>
                      ) : (
                        <span className="muted">Not registered</span>
                      )}
                    </td>
                    <td className="num">
                      <ScoreBadge score={employee.today?.productivityScore ?? null} />
                    </td>
                    <td className="num">{formatDuration(employee.today?.activeSec ?? 0)}</td>
                    <td className="num">{formatDuration(employee.today?.idleSec ?? 0)}</td>
                    <td className="num">{employee.today?.screenshotCount ?? 0}</td>
                    <td>
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <Link className="btn sm" to={`/timeline?employeeId=${employee.id}`}>
                          Timeline
                        </Link>
                        {isAdmin ? (
                          <>
                            <button className="btn sm icon" onClick={() => openEdit(employee)} aria-label="Edit">
                              <Pencil size={14} />
                            </button>
                            <button
                              className="btn sm icon"
                              onClick={() => setResetTarget(employee)}
                              aria-label="Reset password"
                            >
                              <KeyRound size={14} />
                            </button>
                            {employee.id !== user?.id && employee.status === 'active' ? (
                              <button
                                className="btn sm icon danger"
                                onClick={() => deactivate(employee)}
                                aria-label="Deactivate"
                              >
                                <UserX size={14} />
                              </button>
                            ) : null}
                          </>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {data ? (
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        ) : null}
      </Card>

      <Modal
        open={creating || Boolean(editing)}
        title={editing ? `Edit ${editing.name}` : 'Add employee'}
        onClose={() => {
          setCreating(false);
          setEditing(null);
        }}
      >
        <form className="stack" onSubmit={submit}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Full name</span>
              <input
                className="input"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Work email</span>
              <input
                className="input"
                type="email"
                value={form.email}
                onChange={(event) => setForm({ ...form, email: event.target.value })}
                required
              />
            </label>
            {!editing ? (
              <label className="field">
                <span className="field-label">Temporary password</span>
                <input
                  className="input"
                  type="text"
                  minLength={8}
                  value={form.password}
                  onChange={(event) => setForm({ ...form, password: event.target.value })}
                  required
                />
              </label>
            ) : null}
            <label className="field">
              <span className="field-label">Employee code</span>
              <input
                className="input"
                value={form.employeeCode}
                onChange={(event) => setForm({ ...form, employeeCode: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Role</span>
              <select
                className="select"
                value={form.role}
                onChange={(event) => setForm({ ...form, role: event.target.value as Role })}
              >
                <option value="employee">Employee</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Team</span>
              <select
                className="select"
                value={form.teamId}
                onChange={(event) => setForm({ ...form, teamId: event.target.value })}
              >
                <option value="">No team</option>
                {(teams ?? []).map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span className="field-label">Designation</span>
              <input
                className="input"
                value={form.designation}
                onChange={(event) => setForm({ ...form, designation: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Department</span>
              <input
                className="input"
                value={form.department}
                onChange={(event) => setForm({ ...form, department: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Avatar colour</span>
              <input
                className="input"
                type="color"
                value={form.avatarColor}
                onChange={(event) => setForm({ ...form, avatarColor: event.target.value })}
              />
            </label>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              className="btn"
              type="button"
              onClick={() => {
                setCreating(false);
                setEditing(null);
              }}
            >
              Cancel
            </button>
            <button className="btn primary" type="submit" disabled={saving || updating}>
              {editing ? 'Save changes' : 'Create employee'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(resetTarget)}
        title={resetTarget ? `Reset password — ${resetTarget.name}` : ''}
        onClose={() => setResetTarget(null)}
      >
        <form className="stack" onSubmit={submitReset}>
          <label className="field">
            <span className="field-label">New password</span>
            <input
              className="input"
              type="text"
              minLength={8}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              required
            />
            <span className="field-hint">Minimum 8 characters. The employee signs in with this immediately.</span>
          </label>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" type="button" onClick={() => setResetTarget(null)}>
              Cancel
            </button>
            <button className="btn primary" type="submit" disabled={resetting}>
              Reset password
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
