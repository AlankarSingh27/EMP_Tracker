import { FormEvent, useState } from 'react';
import { Archive, Pencil, Plus } from 'lucide-react';
import {
  useArchiveProductMutation,
  useCreateProductMutation,
  useProductUsageQuery,
  useProductsQuery,
  useTeamsQuery,
  useUpdateProductMutation,
} from '../api/endpoints';
import { useAppDispatch } from '../app/hooks';
import { pushToast } from '../features/ui/uiSlice';
import { HourlyBars } from '../components/charts';
import { Badge, Card, CardHeader, EmptyState, LoadingBlock, Modal } from '../components/ui';
import { daysAgoIso, formatDuration, formatShortDate, todayIso } from '../lib/format';
import type { Product, ProductStatus } from '../api/types';

interface ProductForm {
  name: string;
  code: string;
  description: string;
  category: string;
  status: ProductStatus;
  ownerTeamId: string;
  color: string;
  dailyTargetHours: number;
}

const EMPTY_PRODUCT: ProductForm = {
  name: '',
  code: '',
  description: '',
  category: 'Product',
  status: 'active',
  ownerTeamId: '',
  color: '#0f766e',
  dailyTargetHours: 4,
};

export default function ProductsPage() {
  const dispatch = useAppDispatch();
  const to = todayIso();
  const from = daysAgoIso(13);
  const [status, setStatus] = useState('');
  const { data: products, isLoading, isError } = useProductsQuery({ status: status || undefined, from, to });
  const { data: teams } = useTeamsQuery();
  const [createProduct] = useCreateProductMutation();
  const [updateProduct] = useUpdateProductMutation();
  const [archiveProduct] = useArchiveProductMutation();

  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; product: Product | null } | null>(null);
  const [form, setForm] = useState<ProductForm>(EMPTY_PRODUCT);
  const [usageFor, setUsageFor] = useState<Product | null>(null);

  const usage = useProductUsageQuery({ id: usageFor?.id ?? '', from, to }, { skip: !usageFor });

  const openModal = (product: Product | null) => {
    setForm(
      product
        ? {
            name: product.name,
            code: product.code,
            description: product.description,
            category: product.category,
            status: product.status,
            ownerTeamId: product.ownerTeamId ?? '',
            color: product.color,
            dailyTargetHours: Math.round(product.dailyTargetSec / 3600),
          }
        : EMPTY_PRODUCT,
    );
    setModal({ mode: product ? 'edit' : 'create', product });
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    const body = {
      name: form.name.trim(),
      code: form.code.trim().toUpperCase(),
      description: form.description.trim(),
      category: form.category.trim(),
      status: form.status,
      ownerTeamId: form.ownerTeamId || null,
      color: form.color,
      dailyTargetSec: Math.max(0, Math.round(form.dailyTargetHours * 3600)),
    };

    try {
      if (modal?.mode === 'edit' && modal.product) {
        await updateProduct({ id: modal.product.id, body }).unwrap();
        dispatch(pushToast({ tone: 'success', message: `${body.name} updated` }));
      } else {
        await createProduct(body).unwrap();
        dispatch(pushToast({ tone: 'success', message: `${body.name} created` }));
      }
      setModal(null);
    } catch (err) {
      const message = (err as { error?: { message?: string } }).error?.message ?? 'Could not save the product';
      dispatch(pushToast({ tone: 'error', message }));
    }
  };

  const archive = async (product: Product) => {
    try {
      await archiveProduct(product.id).unwrap();
      dispatch(pushToast({ tone: 'info', message: `${product.name} archived` }));
    } catch {
      dispatch(pushToast({ tone: 'error', message: 'Could not archive the product' }));
    }
  };

  if (isLoading) return <LoadingBlock label="Loading products…" />;
  if (isError) return <EmptyState title="Products unavailable" description="The API could not be reached." />;

  const items = products ?? [];

  return (
    <>
      <Card>
        <CardHeader
          title="Products"
          subtitle={`Time tracked against each product · ${formatShortDate(from)} – ${formatShortDate(to)}`}
          actions={
            <div className="row">
              <select
                className="select"
                style={{ width: 160 }}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
                aria-label="Status"
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="archived">Archived</option>
              </select>
              <button className="btn primary sm" onClick={() => openModal(null)}>
                <Plus size={14} /> New product
              </button>
            </div>
          }
        />

        {items.length === 0 ? (
          <EmptyState title="No products" description="Create a product to group tracked time by project." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Owner team</th>
                  <th>Status</th>
                  <th className="num">Daily target</th>
                  <th className="num">Tracked (14d)</th>
                  <th className="num">Employees</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <div className="row">
                        <span className="dot" style={{ background: product.color, width: 10, height: 10 }} />
                        <div>
                          <div className="person-name">
                            {product.name} <span className="muted">{product.code}</span>
                          </div>
                          <div className="person-sub">{product.description}</div>
                        </div>
                      </div>
                    </td>
                    <td>{product.ownerTeamName ?? '—'}</td>
                    <td>
                      <Badge tone={product.status === 'active' ? 'good' : product.status === 'paused' ? 'warn' : 'muted'}>
                        {product.status}
                      </Badge>
                    </td>
                    <td className="num">{formatDuration(product.dailyTargetSec)}</td>
                    <td className="num">{formatDuration(product.trackedSec ?? 0)}</td>
                    <td className="num">{product.activeEmployees ?? 0}</td>
                    <td>
                      <div className="row" style={{ justifyContent: 'flex-end' }}>
                        <button className="btn sm" onClick={() => setUsageFor(product)}>
                          Usage
                        </button>
                        <button className="btn sm icon" onClick={() => openModal(product)} aria-label="Edit product">
                          <Pencil size={14} />
                        </button>
                        {product.status !== 'archived' ? (
                          <button
                            className="btn sm icon danger"
                            onClick={() => archive(product)}
                            aria-label="Archive product"
                          >
                            <Archive size={14} />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(modal)}
        title={modal?.mode === 'edit' ? `Edit ${modal.product?.name}` : 'New product'}
        onClose={() => setModal(null)}
      >
        <form className="stack" onSubmit={save}>
          <div className="form-grid">
            <label className="field">
              <span className="field-label">Name</span>
              <input
                className="input"
                value={form.name}
                onChange={(event) => setForm({ ...form, name: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Code</span>
              <input
                className="input"
                maxLength={16}
                value={form.code}
                onChange={(event) => setForm({ ...form, code: event.target.value })}
                required
              />
            </label>
            <label className="field">
              <span className="field-label">Category</span>
              <input
                className="input"
                value={form.category}
                onChange={(event) => setForm({ ...form, category: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field-label">Status</span>
              <select
                className="select"
                value={form.status}
                onChange={(event) => setForm({ ...form, status: event.target.value as ProductStatus })}
              >
                <option value="active">Active</option>
                <option value="paused">Paused</option>
                <option value="archived">Archived</option>
              </select>
            </label>
            <label className="field">
              <span className="field-label">Owner team</span>
              <select
                className="select"
                value={form.ownerTeamId}
                onChange={(event) => setForm({ ...form, ownerTeamId: event.target.value })}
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
              <span className="field-label">Daily target (hours)</span>
              <input
                className="input"
                type="number"
                min={0}
                max={24}
                step={0.5}
                value={form.dailyTargetHours}
                onChange={(event) => setForm({ ...form, dailyTargetHours: Number(event.target.value) })}
              />
            </label>
            <label className="field">
              <span className="field-label">Colour</span>
              <input
                className="input"
                type="color"
                value={form.color}
                onChange={(event) => setForm({ ...form, color: event.target.value })}
              />
            </label>
            <label className="field full">
              <span className="field-label">Description</span>
              <input
                className="input"
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </label>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button className="btn" type="button" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button className="btn primary" type="submit">
              {modal?.mode === 'edit' ? 'Save product' : 'Create product'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(usageFor)}
        title={usageFor ? `${usageFor.name} — usage` : ''}
        onClose={() => setUsageFor(null)}
        wide
      >
        {usage.isLoading ? (
          <LoadingBlock label="Loading usage…" />
        ) : usage.data ? (
          <div className="stack">
            <HourlyBars
              color={usageFor?.color}
              hours={usage.data.series.map((point) => ({
                label: formatShortDate(point.date).split(' ')[1] ?? point.date,
                value: point.durationSec / 3600,
                tooltip: `${formatShortDate(point.date)}: ${formatDuration(point.durationSec)} · ${point.employees} employees`,
              }))}
            />
            <div>
              <div className="field-label" style={{ marginBottom: 8 }}>
                Top contributors
              </div>
              <div className="stack sm">
                {usage.data.topEmployees.map((employee) => (
                  <div className="feed-item" key={employee.employeeId}>
                    <div style={{ flex: 1 }}>{employee.name}</div>
                    <span className="tabular strong">{formatDuration(employee.durationSec)}</span>
                  </div>
                ))}
                {usage.data.topEmployees.length === 0 ? (
                  <div className="muted">No tracked time for this product in the range.</div>
                ) : null}
              </div>
            </div>
          </div>
        ) : (
          <div className="muted">Usage is unavailable.</div>
        )}
      </Modal>
    </>
  );
}
