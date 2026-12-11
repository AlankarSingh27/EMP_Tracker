import { ReactNode, useEffect } from 'react';
import { X } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../app/hooks';
import { dismissToast } from '../features/ui/uiSlice';
import { initials, scoreTone, STATE_COLOR, STATE_LABEL } from '../lib/format';
import type { ActivityState } from '../api/types';

export function Avatar({ name, color, size = 'md' }: { name: string; color?: string; size?: 'md' | 'lg' }) {
  return (
    <span className={`avatar ${size === 'lg' ? 'lg' : ''}`} style={{ background: color ?? '#0f766e' }}>
      {initials(name)}
    </span>
  );
}

export function Person({
  name,
  sub,
  color,
  size = 'md',
}: {
  name: string;
  sub?: string | null;
  color?: string;
  size?: 'md' | 'lg';
}) {
  return (
    <div className="person">
      <Avatar name={name} color={color} size={size} />
      <div style={{ minWidth: 0 }}>
        <div className="person-name">{name}</div>
        {sub ? <div className="person-sub">{sub}</div> : null}
      </div>
    </div>
  );
}

export function Badge({ tone = 'muted', children }: { tone?: 'good' | 'warn' | 'bad' | 'info' | 'muted'; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <Badge tone="muted">No data</Badge>;
  return <Badge tone={scoreTone(score)}>{score}%</Badge>;
}

export function StateTag({ state }: { state: ActivityState }) {
  return (
    <span className="state-tag" style={{ background: STATE_COLOR[state] }}>
      {STATE_LABEL[state]}
    </span>
  );
}

export function Card({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <section className={`card ${className}`}>{children}</section>;
}

export function CardHeader({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="card-header">
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="card-title">{title}</div>
        {subtitle ? <div className="card-subtitle">{subtitle}</div> : null}
      </div>
      {actions}
    </header>
  );
}

export function StatCard({
  label,
  value,
  foot,
  icon,
  accent,
}: {
  label: string;
  value: ReactNode;
  foot?: ReactNode;
  icon?: ReactNode;
  accent?: string;
}) {
  return (
    <div className="stat" style={accent ? ({ ['--stat-accent' as string]: accent } as never) : undefined}>
      <div className="row between">
        <span className="stat-label">{label}</span>
        {icon ? <span className="stat-icon">{icon}</span> : null}
      </div>
      <div className="stat-value">{value}</div>
      {foot ? <div className="stat-foot">{foot}</div> : null}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  footer,
  wide = false,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <header className="modal-header">
          <div className="modal-title">{title}</div>
          <button className="btn ghost icon" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer ? <footer className="modal-footer">{footer}</footer> : null}
      </div>
    </div>
  );
}

export function Spinner({ large = false }: { large?: boolean }) {
  return <span className={`spinner ${large ? 'lg' : ''}`} />;
}

export function LoadingBlock({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="empty">
      <Spinner large />
      <span>{label}</span>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      {icon}
      <div className="empty-title">{title}</div>
      {description ? <div>{description}</div> : null}
      {action}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className={option.value === value ? 'active' : ''}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function ToastHost() {
  const toasts = useAppSelector((state) => state.ui.toasts);
  const dispatch = useAppDispatch();

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => dispatch(dismissToast(toasts[0].id)), 4200);
    return () => clearTimeout(timer);
  }, [toasts, dispatch]);

  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast ${toast.tone}`} onClick={() => dispatch(dismissToast(toast.id))}>
          {toast.message}
        </div>
      ))}
    </div>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="pagination">
      <span>
        {total === 0 ? 'No records' : `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}
      </span>
      <div className="row">
        <button className="btn sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          Previous
        </button>
        <span className="tabular">
          Page {page} / {pages}
        </span>
        <button className="btn sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
          Next
        </button>
      </div>
    </div>
  );
}
