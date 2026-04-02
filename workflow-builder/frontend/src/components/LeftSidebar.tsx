/**
 * LeftSidebar — tabbed panel with "Nodes" and "Alerts" views.
 * Alerts tab shows ALL alert types (FX FRO, FI Spoofing, FI Wash)
 * with full payload details clearly visible.
 */
import { useState } from 'react';
import { CATEGORY_META, type NodeCategory } from '../data/nodeTypes';
import { useWorkflowStore } from '../store/workflowStore';
import type { AlertDef } from '../store/workflowStore';
import { TEMPLATES } from '../templates';
import type { Node, Edge } from '@xyflow/react';

/* ── Scenario config ───────────────────────────────────────────────────── */
const SCENARIO_STYLE: Record<string, { colour: string; bg: string; label: string }> = {
  fx_front_running: { colour: '#f97316', bg: '#fff7ed', label: 'FX FRO'     },
  fi_spoofing:      { colour: '#3b82f6', bg: '#eff6ff', label: 'FI Spoof'   },
  fi_wash_trading:  { colour: '#8b5cf6', bg: '#f5f3ff', label: 'FI Wash'    },
};

const DISP_STYLE: Record<string, { colour: string; bg: string; border: string }> = {
  'ESCALATE':     { colour: '#dc2626', bg: '#fef2f2', border: '#fca5a5' },
  'HUMAN REVIEW': { colour: '#d97706', bg: '#fffbeb', border: '#fcd34d' },
  'CLOSE':        { colour: '#059669', bg: '#ecfdf5', border: '#6ee7b7' },
};

const SCENARIO_TEMPLATE: Record<string, keyof typeof TEMPLATES> = {
  fx_front_running: 'fx_fro',
  fi_spoofing:      'fi_spoof',
  fi_wash_trading:  'fi_wash',
};

/* ── Severity dot ──────────────────────────────────────────────────────── */
function SeverityDot({ sev }: { sev: string }) {
  const c = sev === 'HIGH' ? '#dc2626' : sev === 'MEDIUM' ? '#d97706' : '#6b7280';
  return <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: c }} />;
}

/* ── Alert card ────────────────────────────────────────────────────────── */
function AlertCard({ alert, active, onLoad }: {
  alert: AlertDef;
  active: boolean;
  onLoad: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const sc  = SCENARIO_STYLE[alert.alert_type] ?? { colour: '#6b7280', bg: '#f9fafb', label: '?' };
  const ds  = DISP_STYLE[alert.expected_disposition] ?? { colour: '#6b7280', bg: '#f9fafb', border: '#e5e7eb' };

  const startT = alert.start_time.slice(11, 16);
  const endT   = alert.end_time.slice(11, 16);
  const dateStr= new Date(alert.start_time).toLocaleDateString('en-GB', { day:'2-digit', month:'short' });

  return (
    <div className={`rounded-xl border transition-all overflow-hidden mb-2 ${active ? 'ring-2' : ''}`}
         style={{
           borderColor: active ? sc.colour : 'var(--border)',
           background: 'var(--bg-panel)',
         }}>
      {/* ── Scenario type bar ─────────────────────────────────────── */}
      <div className="h-0.5" style={{ background: sc.colour }} />

      <div className="p-3">
        {/* ── Header row ────────────────────────────────────────────── */}
        <div className="flex items-start gap-2 mb-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 mb-0.5">
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                    style={{ background: sc.colour + '20', color: sc.colour }}>
                {sc.label}
              </span>
              <span className="text-[9px] font-mono" style={{ color: 'var(--text-3)' }}>{alert.alert_id}</span>
              <SeverityDot sev={alert.severity} />
            </div>
            <div className="text-[13px] font-semibold leading-snug" style={{ color: 'var(--text-1)' }}>
              {alert.trader_name}
            </div>
            <div className="text-[10px] mt-0.5" style={{ color: 'var(--text-2)' }}>
              {alert.desk}
            </div>
          </div>

          {/* Disposition */}
          <div className="flex-shrink-0 px-2 py-0.5 rounded-full border text-[10px] font-semibold"
               style={{ background: ds.bg, borderColor: ds.border, color: ds.colour }}>
            {alert.expected_disposition}
          </div>
        </div>

        {/* ── Context chips ─────────────────────────────────────────── */}
        <div className="flex flex-wrap gap-1.5 mb-2">
          <Chip label="Pair"   value={alert.instrument} />
          <Chip label="Book"   value={alert.book} />
          <Chip label="Window" value={`${alert.window_minutes}m`} />
          <Chip label="Date"   value={`${dateStr} ${startT}–${endT}`} />
          {alert.flag_count > 0 && (
            <Chip label="Flags" value={String(alert.flag_count)} colour="#dc2626" />
          )}
        </div>

        {/* ── Description ───────────────────────────────────────────── */}
        <p className="text-[11px] leading-snug mb-2" style={{ color: 'var(--text-2)' }}>
          {alert.description}
        </p>

        {/* ── Payload toggle ────────────────────────────────────────── */}
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-[10px] font-medium mb-2 flex items-center gap-1 hover:opacity-70 transition-opacity"
          style={{ color: sc.colour }}>
          {expanded ? '▾' : '▸'} Alert Payload
        </button>

        {expanded && alert.payload && (
          <div className="rounded-lg p-2.5 mb-2 border font-mono"
               style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            {Object.entries(alert.payload).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 text-[10px] py-0.5">
                <span style={{ color: 'var(--text-3)' }}>{k.replace(/_/g, ' ')}</span>
                <span className="font-semibold" style={{ color: 'var(--text-1)' }}>{String(v)}</span>
              </div>
            ))}
          </div>
        )}

        {/* ── Load button ───────────────────────────────────────────── */}
        <button
          onClick={onLoad}
          className="w-full py-1.5 rounded-lg text-[11px] font-semibold border transition-all hover:opacity-80"
          style={active
            ? { background: sc.colour, color: '#fff', borderColor: sc.colour }
            : { background: sc.colour + '12', color: sc.colour, borderColor: sc.colour + '40' }}>
          {active ? '✓ Loaded' : '→ Load into workflow'}
        </button>
      </div>
    </div>
  );
}

function Chip({ label, value, colour }: { label: string; value: string; colour?: string }) {
  return (
    <span className="flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded border"
          style={{ borderColor: 'var(--border)', background: 'var(--bg-sidebar)' }}>
      <span style={{ color: 'var(--text-3)' }}>{label}</span>
      <span className="font-semibold" style={{ color: colour ?? 'var(--text-1)' }}>{value}</span>
    </span>
  );
}

/* ── Nodes tab ──────────────────────────────────────────────────────────── */
function NodesTab() {
  const [open, setOpen] = useState<NodeCategory | null>('trigger');
  const { nodeCatalog, catalogLoaded } = useWorkflowStore();

  const onDragStart = (e: React.DragEvent, type: string) => {
    e.dataTransfer.setData('application/surveillance-node', type);
    e.dataTransfer.effectAllowed = 'move';
  };

  const categories = Object.entries(CATEGORY_META) as [NodeCategory, typeof CATEGORY_META[NodeCategory]][];

  return (
    <>
      {catalogLoaded && (
        <div className="px-3 py-1.5 flex items-center gap-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
          <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>live from backend</span>
        </div>
      )}
      <div className="flex-1 overflow-y-auto">
        {categories.map(([catKey, catMeta]) => {
          const nodes = nodeCatalog.filter((n) => n.category === catKey);
          const isOpen = open === catKey;
          return (
            <div key={catKey} className="border-b" style={{ borderColor: 'var(--border)' }}>
              <button
                onClick={() => setOpen(isOpen ? null : catKey)}
                className="w-full flex items-center gap-2 px-3 py-2 text-left transition-colors hover:opacity-80"
                style={{ background: 'var(--bg-sidebar)' }}>
                <span className="text-sm">{catMeta.icon}</span>
                <span className="text-[11px] font-semibold flex-1" style={{ color: 'var(--text-1)' }}>
                  {catMeta.label}
                </span>
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded"
                      style={{ background: catMeta.colour + '20', color: catMeta.colour }}>
                  {nodes.length}
                </span>
                <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>
                  {isOpen ? '▾' : '▸'}
                </span>
              </button>

              {isOpen && (
                <div className="px-2 pb-2 space-y-1">
                  {nodes.map((node) => (
                    <div key={node.type}
                      draggable
                      onDragStart={(e) => onDragStart(e, node.type)}
                      title={node.description}
                      className="px-2.5 py-2 rounded-lg cursor-grab active:cursor-grabbing border transition-all group hover:shadow-sm"
                      style={{
                        background: 'var(--bg-panel)',
                        borderColor: 'var(--border)',
                      }}>
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: node.colour }} />
                        <span className="text-[11px] font-medium flex-1 leading-tight" style={{ color: 'var(--text-1)' }}>
                          {node.label}
                        </span>
                        <span className="text-[9px] opacity-0 group-hover:opacity-100 transition-opacity"
                              style={{ color: 'var(--text-3)' }}>⠿</span>
                      </div>
                      <p className="text-[9px] mt-0.5 leading-snug line-clamp-1" style={{ color: 'var(--text-3)' }}>
                        {node.description}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/* ── Alerts tab ──────────────────────────────────────────────────────────── */
function AlertsTab() {
  const { alerts, activeAlertId, loadAlert, loadTemplate, nodes } = useWorkflowStore();
  const [filter, setFilter] = useState<string>('all');

  const hasTrigger = nodes.some((n) => (n.data as Record<string, unknown>).type === 'trigger');

  const alertTypes = ['all', ...new Set(alerts.map((a) => a.alert_type))];
  const filtered = filter === 'all' ? alerts : alerts.filter((a) => a.alert_type === filter);

  // Counts by disposition
  const escalated   = alerts.filter((a) => a.expected_disposition === 'ESCALATE').length;
  const review      = alerts.filter((a) => a.expected_disposition === 'HUMAN REVIEW').length;
  const closed      = alerts.filter((a) => a.expected_disposition === 'CLOSE').length;

  const handleLoad = (alert: AlertDef) => {
    // If no trigger node yet, load the matching template first
    if (!hasTrigger) {
      const tmplKey = SCENARIO_TEMPLATE[alert.alert_type] ?? 'fx_fro';
      const t = TEMPLATES[tmplKey];
      loadTemplate(t.template.nodes as Node[], t.template.edges as Edge[]);
    }
    // Small delay to let nodes render before patching config
    setTimeout(() => loadAlert(alert.alert_id), 50);
  };

  return (
    <div className="flex flex-col flex-1 overflow-hidden">
      {/* Summary row */}
      <div className="px-3 py-2 grid grid-cols-3 gap-1.5 border-b" style={{ borderColor: 'var(--border)' }}>
        <StatPill label="Escalated" count={escalated} colour="#dc2626" />
        <StatPill label="Review"    count={review}    colour="#d97706" />
        <StatPill label="Closed"    count={closed}    colour="#059669" />
      </div>

      {/* Type filter */}
      <div className="px-3 py-2 flex gap-1.5 flex-wrap border-b" style={{ borderColor: 'var(--border)' }}>
        {alertTypes.map((t) => {
          const sc = SCENARIO_STYLE[t];
          const isActive = filter === t;
          return (
            <button key={t} onClick={() => setFilter(t)}
                    className="text-[10px] font-semibold px-2 py-0.5 rounded-full border transition-all"
                    style={isActive
                      ? { background: sc?.colour ?? 'var(--brand)', color: '#fff', borderColor: sc?.colour ?? 'var(--brand)' }
                      : { background: 'var(--bg-sidebar)', color: 'var(--text-2)', borderColor: 'var(--border)' }}>
              {t === 'all' ? 'All' : sc?.label ?? t}
            </button>
          );
        })}
      </div>

      {!hasTrigger && (
        <div className="mx-3 mt-2 px-2.5 py-2 rounded-lg border text-[10px]"
             style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }}>
          💡 Click an alert to auto-load the matching workflow template
        </div>
      )}

      {/* Cards */}
      <div className="flex-1 overflow-y-auto px-3 py-2">
        {filtered.length === 0 ? (
          <p className="text-center text-xs py-8" style={{ color: 'var(--text-3)' }}>No alerts found</p>
        ) : filtered.map((alert) => (
          <AlertCard
            key={alert.alert_id}
            alert={alert}
            active={activeAlertId === alert.alert_id}
            onLoad={() => handleLoad(alert)}
          />
        ))}
      </div>
    </div>
  );
}

function StatPill({ label, count, colour }: { label: string; count: number; colour: string }) {
  return (
    <div className="flex flex-col items-center py-1.5 rounded-lg border"
         style={{ background: colour + '10', borderColor: colour + '30' }}>
      <span className="text-base font-black leading-none" style={{ color: colour }}>{count}</span>
      <span className="text-[9px] font-medium mt-0.5" style={{ color: colour + 'cc' }}>{label}</span>
    </div>
  );
}

/* ── LeftSidebar (tabs) ─────────────────────────────────────────────────── */
export function LeftSidebar() {
  const [tab, setTab] = useState<'nodes' | 'alerts'>('alerts');
  const { alerts } = useWorkflowStore();

  const escalatedCount = alerts.filter((a) => a.expected_disposition === 'ESCALATE').length;

  return (
    <aside className="w-full h-full flex flex-col overflow-hidden border-r"
           style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>

      {/* ── Tab bar ────────────────────────────────────────────────── */}
      <div className="flex border-b flex-shrink-0" style={{ borderColor: 'var(--border)' }}>
        {([
          { key: 'alerts', label: 'Alerts', badge: escalatedCount > 0 ? escalatedCount : null },
          { key: 'nodes',  label: 'Node Library', badge: null },
        ] as const).map(({ key, label, badge }) => (
          <button key={key} onClick={() => setTab(key)}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-[11px] font-semibold border-b-2 transition-colors"
                  style={{
                    borderColor: tab === key ? 'var(--brand)' : 'transparent',
                    color: tab === key ? 'var(--brand)' : 'var(--text-3)',
                    background: 'var(--bg-sidebar)',
                  }}>
            {label}
            {badge !== null && (
              <span className="w-4 h-4 rounded-full text-[8px] font-black text-white flex items-center justify-center"
                    style={{ background: '#dc2626' }}>
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Content ─────────────────────────────────────────────────── */}
      {tab === 'nodes'  && <div className="flex flex-col flex-1 overflow-hidden"><NodesTab /></div>}
      {tab === 'alerts' && <AlertsTab />}
    </aside>
  );
}
