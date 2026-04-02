import {} from 'react';
import { TEMPLATES } from '../templates';
import { useWorkflowStore } from '../store/workflowStore';
import type { RunHistoryEntry } from '../store/workflowStore';
import type { Node, Edge } from '@xyflow/react';

interface Props {
  onRun: () => void;
  dark: boolean;
  onToggleTheme: () => void;
}

const DISP_STYLE: Record<string, { bg: string; text: string; dot: string }> = {
  'CLOSE':        { bg: 'bg-emerald-500/10 border border-emerald-500/30', text: 'text-emerald-600 dark:text-emerald-400', dot: 'bg-emerald-500' },
  'HUMAN REVIEW': { bg: 'bg-amber-500/10 border border-amber-500/30',     text: 'text-amber-600 dark:text-amber-400',   dot: 'bg-amber-500'   },
  'ESCALATE':     { bg: 'bg-red-500/10 border border-red-500/30',         text: 'text-red-600 dark:text-red-400',       dot: 'bg-red-500'     },
};

function HistoryDrawer({ onClose }: { onClose: () => void }) {
  const { runHistory, loadRun } = useWorkflowStore();
  return (
    <div className="absolute top-full right-0 mt-1 w-72 z-50 rounded-xl shadow-2xl overflow-hidden border"
         style={{ background: 'var(--bg-panel)', borderColor: 'var(--border)' }}>
      <div className="flex items-center justify-between px-3 py-2.5 border-b"
           style={{ borderColor: 'var(--border)' }}>
        <span className="text-xs font-semibold" style={{ color: 'var(--text-1)' }}>Run History</span>
        <button onClick={onClose} className="text-xs px-1 rounded hover:bg-red-500/10"
                style={{ color: 'var(--text-3)' }}>✕</button>
      </div>
      {runHistory.length === 0 ? (
        <p className="text-xs text-center py-6" style={{ color: 'var(--text-3)' }}>No runs yet</p>
      ) : (
        <div className="max-h-64 overflow-y-auto divide-y" style={{ borderColor: 'var(--border)' }}>
          {runHistory.map((run: RunHistoryEntry) => {
            const s = DISP_STYLE[run.disposition];
            return (
              <button key={run.id} onClick={() => { loadRun(run.id); onClose(); }}
                      className="w-full text-left px-3 py-2.5 hover:opacity-80 transition-opacity"
                      style={{ background: 'var(--bg-panel)' }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium truncate" style={{ color: 'var(--text-1)' }}>{run.label}</span>
                  {s && (
                    <span className={`flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-full ${s.bg} ${s.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full ${s.dot}`} />
                      {run.disposition}
                    </span>
                  )}
                </div>
                <div className="flex gap-3 mt-0.5">
                  <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>{new Date(run.ts).toLocaleTimeString()}</span>
                  <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>{run.flagCount} flags</span>
                  <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>{(run.durationMs/1000).toFixed(1)}s</span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function WorkflowToolbar({ onRun, dark, onToggleTheme }: Props) {
  const { loadTemplate, clearCanvas, isRunning, nodes, disposition, flagCount,
          runHistory, historyOpen, setHistoryOpen } = useWorkflowStore();

  const handleLoad = (key: keyof typeof TEMPLATES) => {
    const t = TEMPLATES[key];
    loadTemplate(t.template.nodes as Node[], t.template.edges as Edge[]);
  };

  const disp = disposition ? DISP_STYLE[disposition] : null;

  return (
    <header className="h-13 flex-shrink-0 flex items-center px-4 gap-3 border-b"
            style={{ background: 'var(--bg-panel)', borderColor: 'var(--border)', minHeight: '52px' }}>

      {/* ── Brand ─────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 mr-1 select-none">
        {/* Logo mark */}
        <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white text-xs font-black"
             style={{ background: 'linear-gradient(135deg, #2563eb, #1d4ed8)' }}>
          dS
        </div>
        <div className="leading-none">
          <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-1)' }}>db</span>
          <span className="text-sm font-bold tracking-tight" style={{ color: 'var(--brand)' }}>Sherpa</span>
        </div>
        <div className="hidden sm:block h-5 w-px mx-1" style={{ background: 'var(--border-md)' }} />
        <span className="hidden sm:block text-[10px] font-mono px-1.5 py-0.5 rounded"
              style={{ background: 'var(--bg-sidebar)', color: 'var(--text-3)' }}>
          workflow builder
        </span>
      </div>

      <div className="h-5 w-px" style={{ background: 'var(--border-md)' }} />

      {/* ── Load templates ────────────────────────────────────────────── */}
      <div className="flex items-center gap-1.5">
        <span className="text-[10px] font-medium mr-0.5" style={{ color: 'var(--text-3)' }}>Load</span>
        {Object.entries(TEMPLATES).map(([key, t]) => (
          <button key={key}
            onClick={() => handleLoad(key as keyof typeof TEMPLATES)}
            disabled={isRunning}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all hover:opacity-80 disabled:opacity-40"
            style={{ background: t.colour + '18', borderColor: t.colour + '50', color: t.colour }}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="h-5 w-px" style={{ background: 'var(--border-md)' }} />

      {/* ── Clear ────────────────────────────────────────────────────── */}
      <button onClick={clearCanvas} disabled={isRunning}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all hover:opacity-70 disabled:opacity-40"
              style={{ borderColor: 'var(--border-md)', color: 'var(--text-2)', background: 'var(--bg-input)' }}>
        Clear
      </button>

      {/* ── Spacer ───────────────────────────────────────────────────── */}
      <div className="flex-1" />

      {/* ── Disposition badge ─────────────────────────────────────────── */}
      {disp && disposition && (
        <div className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold ${disp.bg} ${disp.text}`}>
          <span className={`w-2 h-2 rounded-full ${disp.dot}`} />
          {disposition}
          {flagCount !== null && <span className="opacity-60">· {flagCount} flags</span>}
        </div>
      )}

      {/* ── History ───────────────────────────────────────────────────── */}
      <div className="relative">
        <button onClick={() => setHistoryOpen(!historyOpen)}
                className="relative px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all hover:opacity-70"
                style={{
                  borderColor: historyOpen ? 'var(--brand)' : 'var(--border-md)',
                  color: historyOpen ? 'var(--brand)' : 'var(--text-2)',
                  background: historyOpen ? 'var(--brand-light)' : 'var(--bg-input)',
                }}>
          History
          {runHistory.length > 0 && (
            <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[8px] font-bold text-white flex items-center justify-center"
                  style={{ background: 'var(--brand)' }}>
              {runHistory.length}
            </span>
          )}
        </button>
        {historyOpen && <HistoryDrawer onClose={() => setHistoryOpen(false)} />}
      </div>

      {/* ── Theme toggle ─────────────────────────────────────────────── */}
      <button onClick={onToggleTheme}
              className="w-8 h-8 rounded-lg flex items-center justify-center border text-base transition-all hover:opacity-70"
              style={{ borderColor: 'var(--border-md)', background: 'var(--bg-input)', color: 'var(--text-2)' }}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
        {dark ? '☀️' : '🌙'}
      </button>

      <div className="h-5 w-px" style={{ background: 'var(--border-md)' }} />

      {/* ── Run ──────────────────────────────────────────────────────── */}
      <button onClick={onRun} disabled={isRunning || nodes.length === 0}
              className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              style={isRunning
                ? { background: 'var(--brand-light)', color: 'var(--brand)', border: '1px solid var(--brand)' }
                : { background: 'var(--brand)', color: '#ffffff', border: '1px solid var(--brand)' }}>
        {isRunning ? '⏳ Running…' : '▶ Run Workflow'}
      </button>
    </header>
  );
}
