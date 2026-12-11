import { FormEvent, useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useChangePasswordMutation, useSettingsQuery, useUpdateSettingsMutation } from '../api/endpoints';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { pushToast } from '../features/ui/uiSlice';
import { Badge, Card, CardHeader, EmptyState, LoadingBlock } from '../components/ui';
import type { AppRule, Category, Settings } from '../api/types';

const EMPTY_RULE: AppRule = { match: '', field: 'app', category: 'productive' };

export default function SettingsPage() {
  const dispatch = useAppDispatch();
  const user = useAppSelector((state) => state.auth.user);
  const isAdmin = user?.role === 'admin';

  const { data, isLoading, isError } = useSettingsQuery();
  const [updateSettings, { isLoading: saving }] = useUpdateSettingsMutation();
  const [changePassword, { isLoading: changing }] = useChangePasswordMutation();

  const [form, setForm] = useState<Settings | null>(null);
  const [rule, setRule] = useState<AppRule>(EMPTY_RULE);
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!form) return;
    try {
      await updateSettings(form).unwrap();
      dispatch(pushToast({ tone: 'success', message: 'Settings saved and pushed to agents' }));
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not save settings';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const addRule = () => {
    if (!form || !rule.match.trim()) return;
    setForm({ ...form, appRules: [...form.appRules, { ...rule, match: rule.match.trim() }] });
    setRule(EMPTY_RULE);
  };

  const removeRule = (index: number) => {
    if (!form) return;
    setForm({ ...form, appRules: form.appRules.filter((_item, i) => i !== index) });
  };

  const submitPassword = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await changePassword(passwords).unwrap();
      setPasswords({ currentPassword: '', newPassword: '' });
      dispatch(pushToast({ tone: 'success', message: 'Password updated' }));
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not change the password';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  if (isLoading) return <LoadingBlock label="Loading settings…" />;
  if (isError || !form) return <EmptyState title="Settings unavailable" description="The API could not be reached." />;

  const numberField = (key: keyof Settings, label: string, hint?: string, step = 1) => (
    <label className="field">
      <span className="field-label">{label}</span>
      <input
        className="input"
        type="number"
        step={step}
        value={form[key] as number}
        disabled={!isAdmin}
        onChange={(event) => setForm({ ...form, [key]: Number(event.target.value) })}
      />
      {hint ? <span className="field-hint">{hint}</span> : null}
    </label>
  );

  return (
    <>
      {isAdmin ? (
        <Card>
          <CardHeader title="Tracking" subtitle="What the desktop agent is allowed to collect" />
          <form className="card-body stack" onSubmit={save}>
            <div className="form-grid">
              {numberField('idleThresholdSec', 'Idle threshold (seconds)', 'No input for this long marks the user idle.')}
              {numberField('screenshotIntervalSec', 'Screenshot interval (seconds)')}
              {numberField('offlineAfterSec', 'Mark offline after (seconds)', 'Heartbeat gap before a device is offline.')}
              <label className="field row">
                <input
                  type="checkbox"
                  checked={form.captureScreenshots}
                  onChange={(event) => setForm({ ...form, captureScreenshots: event.target.checked })}
                />
                <span>Capture screenshots</span>
              </label>
              <label className="field row">
                <input
                  type="checkbox"
                  checked={form.trackWindowTitles}
                  onChange={(event) => setForm({ ...form, trackWindowTitles: event.target.checked })}
                />
                <span>Track window titles and URLs</span>
              </label>
              <label className="field row">
                <input
                  type="checkbox"
                  checked={form.agentEnabled}
                  onChange={(event) => setForm({ ...form, agentEnabled: event.target.checked })}
                />
                <span>Agents may report activity</span>
              </label>
            </div>

            <div className="divider" />

            <div className="form-grid">
              {numberField('neutralWeight', 'Neutral weight', 'Credit given to neutral time (0–1).', 0.05)}
              {numberField('distractedWeight', 'Distracted weight', 'Penalty applied to distracted time.', 0.05)}
              {numberField('idleWeight', 'Idle weight', 'Penalty applied to idle time.', 0.05)}
              {numberField('retentionDays', 'Screenshot retention (days)', 'Screenshots and their Cloudinary assets are deleted after this many days.')}
              {numberField('eventRetentionDays', 'Event retention (days)', 'Raw activity events are pruned after this many days; daily summaries are kept.')}
            </div>

            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn primary" type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save settings'}
              </button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card>
        <CardHeader
          title="Application classification rules"
          subtitle="First matching rule wins — URL rules beat title rules, which beat app rules"
          actions={isAdmin ? <Badge tone="info">{form.appRules.length} rules</Badge> : null}
        />
        <div className="card-body stack">
          {isAdmin ? (
            <div className="toolbar">
              <input
                className="input"
                style={{ maxWidth: 240 }}
                placeholder="Match text, e.g. figma"
                value={rule.match}
                onChange={(event) => setRule({ ...rule, match: event.target.value })}
              />
              <select
                className="select"
                style={{ width: 140 }}
                value={rule.field}
                onChange={(event) => setRule({ ...rule, field: event.target.value as AppRule['field'] })}
                aria-label="Field"
              >
                <option value="app">App name</option>
                <option value="title">Window title</option>
                <option value="url">URL</option>
              </select>
              <select
                className="select"
                style={{ width: 170 }}
                value={rule.category}
                onChange={(event) => setRule({ ...rule, category: event.target.value as Category })}
                aria-label="Category"
              >
                <option value="productive">Productive</option>
                <option value="neutral">Neutral</option>
                <option value="unproductive">Unproductive</option>
              </select>
              <button className="btn" type="button" onClick={addRule}>
                <Plus size={14} /> Add rule
              </button>
            </div>
          ) : null}

          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Match</th>
                  <th>Field</th>
                  <th>Category</th>
                  {isAdmin ? <th /> : null}
                </tr>
              </thead>
              <tbody>
                {form.appRules.map((item, index) => (
                  <tr key={`${item.field}-${item.match}-${index}`}>
                    <td className="strong">{item.match}</td>
                    <td style={{ textTransform: 'capitalize' }}>{item.field}</td>
                    <td>
                      <Badge
                        tone={
                          item.category === 'productive' ? 'good' : item.category === 'neutral' ? 'muted' : 'bad'
                        }
                      >
                        {item.category}
                      </Badge>
                    </td>
                    {isAdmin ? (
                      <td>
                        <div className="row" style={{ justifyContent: 'flex-end' }}>
                          <button className="btn sm icon danger" onClick={() => removeRule(index)} aria-label="Remove rule">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {isAdmin ? (
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn primary" onClick={save} disabled={saving}>
                {saving ? 'Saving…' : 'Save rules'}
              </button>
            </div>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHeader title="Your account" subtitle={`${user?.name} · ${user?.email}`} />
        <form className="card-body stack" onSubmit={submitPassword}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Current password</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={passwords.currentPassword}
                onChange={(event) => setPasswords({ ...passwords, currentPassword: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">New password</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={passwords.newPassword}
                onChange={(event) => setPasswords({ ...passwords, newPassword: event.target.value })}
                required
              />
            </label>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn primary" type="submit" disabled={changing}>
              {changing ? 'Updating…' : 'Change password'}
            </button>
          </div>
        </form>
      </Card>
    </>
  );
}
