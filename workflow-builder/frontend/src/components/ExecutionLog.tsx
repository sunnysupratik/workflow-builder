import { useState, useRef, useCallback } from 'react';
import { useWorkflowStore } from '../store/workflowStore';

const STATUS_ICON: Record<string, string> = { running: '⏳', done: '✓', error: '✗' };
const STATUS_CLR:  Record<string, string> = {
  running: '#f59e0b',
  done:    '#10b981',
  error:   '#ef4444',
};
const DISP_STYLE: Record<string, { bg: string; border: string; text: string; dot: string }> = {
  'CLOSE':        { bg: '#ecfdf5', border: '#a7f3d0', text: '#065f46', dot: '#10b981' },
  'HUMAN REVIEW': { bg: '#fffbeb', border: '#fcd34d', text: '#92400e', dot: '#f59e0b' },
  'ESCALATE':     { bg: '#fef2f2', border: '#fca5a5', text: '#991b1b', dot: '#ef4444' },
};
const DEF_STYLE: Record<string, { bg: string; border: string; text: string }> = {
  'DEFENSIBLE':        { bg: '#ecfdf5', border: '#a7f3d0', text: '#065f46' },
  'WEAKLY_DEFENSIBLE': { bg: '#fffbeb', border: '#fcd34d', text: '#92400e' },
  'NOT_DEFENSIBLE':    { bg: '#fef2f2', border: '#fca5a5', text: '#991b1b' },
};

function parseMemo(memo: string) {
  const sections: { title: string; body: string }[] = [];
  const titles = ['FINDINGS', 'WHAT WAS RULED OUT', 'DEFENSIBILITY FLAG'];
  const parts  = memo.split(/\*?\*?(FINDINGS|WHAT WAS RULED OUT|DEFENSIBILITY FLAG)\*?\*?:?\s*/gi).filter(Boolean);
  let i = 0;
  while (i < parts.length) {
    const upper = parts[i].toUpperCase().trim();
    if (titles.includes(upper)) {
      sections.push({ title: upper, body: (parts[i+1] ?? '').trim() });
      i += 2;
    } else {
      if (!sections.length) sections.push({ title: 'FINDINGS', body: parts[i].trim() });
      else sections[sections.length-1].body += '\n' + parts[i].trim();
      i++;
    }
  }
  return sections.length ? sections : [{ title: 'MEMO', body: memo }];
}

type SectionId = 'flags' | 'summary' | 'ai_memo' | 'downloads';

const DEFAULT_ORDER: SectionId[]  = ['flags', 'summary', 'ai_memo', 'downloads'];
const DEFAULT_HEIGHTS: Record<SectionId, number> = {
  flags: 200, summary: 260, ai_memo: 280, downloads: 110,
};

// ── Resize handle (bottom edge of a card) ────────────────────────────────────
function ResizeHandle({ onResize }: { onResize: (dy: number) => void }) {
  const startY = useRef(0);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    startY.current = e.clientY;

    const onMove = (mv: MouseEvent) => {
      onResize(mv.clientY - startY.current);
      startY.current = mv.clientY;
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [onResize]);

  return (
    <div
      onMouseDown={onMouseDown}
      className="h-1.5 w-full flex items-center justify-center cursor-ns-resize group flex-shrink-0"
      style={{ background: 'transparent' }}
      title="Drag to resize"
    >
      <div className="w-8 h-0.5 rounded-full transition-opacity opacity-0 group-hover:opacity-100"
           style={{ background: 'var(--text-3)' }} />
    </div>
  );
}

// ── Draggable + resizable section card ───────────────────────────────────────
function SectionCard({
  id, height, isDragOver, onDragOver, onDrop, onDragLeave, onHeightChange, children,
}: {
  id: SectionId;
  height: number;
  isDragOver: boolean;
  onDragOver:  (id: SectionId) => void;
  onDrop:      (id: SectionId) => void;
  onDragLeave: () => void;
  onHeightChange: (id: SectionId, delta: number) => void;
  children: React.ReactNode;
}) {
  const handleResize = useCallback((dy: number) => {
    onHeightChange(id, dy);
  }, [id, onHeightChange]);

  return (
    <div
      className="rounded-xl border overflow-hidden flex flex-col flex-shrink-0 transition-shadow"
      style={{
        borderColor: isDragOver ? 'var(--brand)' : 'var(--border)',
        background:  'var(--bg-sidebar)',
        height,
        boxShadow: isDragOver ? '0 0 0 2px var(--brand)' : undefined,
      }}
      onDragOver={(e) => { e.preventDefault(); onDragOver(id); }}
      onDrop={(e)     => { e.preventDefault(); onDrop(id); }}
      onDragLeave={onDragLeave}
    >
      {/* Inner scroll area fills remaining space above resize handle */}
      <div className="flex-1 overflow-y-auto min-h-0">
        {children}
      </div>

      {/* Bottom resize handle */}
      <ResizeHandle onResize={handleResize} />
    </div>
  );
}

// ── Drag grip shown in each card header ──────────────────────────────────────
function DragGrip({ onMouseDown }: { onMouseDown: (e: React.MouseEvent) => void }) {
  return (
    <span
      onMouseDown={onMouseDown}
      title="Drag to reorder"
      className="cursor-grab active:cursor-grabbing select-none text-[14px] px-1 leading-none"
      style={{ color: 'var(--text-3)' }}
    >⠿</span>
  );
}

// ── Main ExecutionLog ─────────────────────────────────────────────────────────
export function ExecutionLog() {
  const [tab, setTab] = useState<'log' | 'results'>('results');
  const [order, setOrder]             = useState<SectionId[]>(DEFAULT_ORDER);
  const [heights, setHeights]         = useState<Record<SectionId, number>>(DEFAULT_HEIGHTS);
  const [dragOverId, setDragOverId]   = useState<SectionId | null>(null);
  const draggingId                    = useRef<SectionId | null>(null);

  const {
    executionLog, isRunning,
    disposition, flagCount, indicatorFlags,
    summaryOutput, aiMemo, excelUrl, excelFilename, auditUrl,
  } = useWorkflowStore();

  const hasResults = !!(disposition || indicatorFlags || summaryOutput || aiMemo || excelUrl);
  const ds = disposition ? DISP_STYLE[disposition] : null;

  // ── Section drag-to-reorder ─────────────────────────────────────────────
  const startDrag = useCallback((e: React.MouseEvent, id: SectionId) => {
    // Use HTML5 DnD by dispatching a synthetic drag, or manage manually
    // We'll manage manually with mouse events for more control
    e.preventDefault();
    draggingId.current = id;

    const onMouseMove = (mv: MouseEvent) => {
      // Find which section the cursor is over by querying data attributes
      const el = document.elementFromPoint(mv.clientX, mv.clientY);
      const card = el?.closest('[data-section-id]') as HTMLElement | null;
      const hovered = card?.dataset.sectionId as SectionId | undefined;
      setDragOverId(hovered ?? null);
    };
    const onMouseUp = () => {
      const targetId = draggingId.current !== null
        ? document.querySelector('[data-section-id][data-drag-over="true"]')
            ?.getAttribute('data-section-id') as SectionId | null
        : null;

      if (targetId && targetId !== id) {
        setOrder(prev => {
          const next = [...prev];
          const from = next.indexOf(id);
          const to   = next.indexOf(targetId);
          next.splice(from, 1);
          next.splice(to, 0, id);
          return next;
        });
      }
      draggingId.current = null;
      setDragOverId(null);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  }, []);

  const handleDrop = useCallback((targetId: SectionId) => {
    const fromId = draggingId.current;
    if (!fromId || fromId === targetId) { setDragOverId(null); return; }
    setOrder(prev => {
      const next = [...prev];
      const from = next.indexOf(fromId);
      const to   = next.indexOf(targetId);
      next.splice(from, 1);
      next.splice(to, 0, fromId);
      return next;
    });
    draggingId.current = null;
    setDragOverId(null);
  }, []);

  const handleHeightChange = useCallback((id: SectionId, delta: number) => {
    setHeights(prev => ({ ...prev, [id]: Math.max(80, prev[id] + delta) }));
  }, []);

  // ── Section renderers ───────────────────────────────────────────────────
  const renderFlags = () => (
    <>
      <div className="px-4 py-2.5 border-b flex items-center gap-2 flex-shrink-0"
           style={{ borderColor: 'var(--border)' }}>
        <DragGrip onMouseDown={(e) => startDrag(e, 'flags')} />
        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-2)' }}>
          Indicator Flags
        </span>
        {flagCount !== null && ds && (
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border ml-auto"
                style={{ background: ds.bg, borderColor: ds.border, color: ds.text }}>
            {flagCount} flagged
          </span>
        )}
      </div>
      <div className="p-3 grid grid-cols-2 gap-x-8 gap-y-1">
        {Object.entries(indicatorFlags!).map(([name, flagged]) => (
          <div key={name} className="flex items-center justify-between gap-2 text-[11px]">
            <span style={{ color: 'var(--text-2)' }}>{name.replace(/_/g, ' ')}</span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded"
                  style={flagged
                    ? { background: '#fef2f2', color: '#dc2626' }
                    : { background: 'var(--bg-hover)', color: 'var(--text-3)' }}>
              {flagged ? 'FLAGGED' : '—'}
            </span>
          </div>
        ))}
      </div>
    </>
  );

  const renderSummary = () => (
    <>
      <div className="px-4 py-2.5 border-b flex items-center gap-2 flex-shrink-0"
           style={{ borderColor: 'var(--border)' }}>
        <DragGrip onMouseDown={(e) => startDrag(e, 'summary')} />
        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-2)' }}>
          Summary
        </span>
      </div>
      <div className="p-3 space-y-2">
        {([
          { key: 'order_lifecycle_sentence', label: 'Orders', icon: '📋' },
          { key: 'trade_metrics_sentence',   label: 'Trades', icon: '📈' },
          { key: 'market_summary',           label: 'Market', icon: '🏦' },
          { key: 'comms_summary',            label: 'Comms',  icon: '💬' },
        ] as const).map(({ key, label, icon }) => {
          const text = summaryOutput![key];
          if (!text) return null;
          return (
            <div key={key} className="rounded-lg p-2.5 border"
                 style={{ borderColor: 'var(--border)', background: 'var(--bg-panel)' }}>
              <p className="text-[9px] font-bold uppercase tracking-wider mb-1 flex items-center gap-1"
                 style={{ color: 'var(--text-3)' }}>
                <span>{icon}</span>{label}
              </p>
              <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-1)' }}>{text}</p>
            </div>
          );
        })}
        {summaryOutput!.combined_summary && (
          <div className="rounded-lg p-3 border"
               style={{ borderColor: 'var(--brand)', background: 'var(--brand-light)' }}>
            <p className="text-[9px] font-bold uppercase tracking-wider mb-1"
               style={{ color: 'var(--brand)' }}>⚡ Combined</p>
            <p className="text-[11px] leading-relaxed font-medium" style={{ color: 'var(--text-1)' }}>
              {summaryOutput!.combined_summary}
            </p>
          </div>
        )}
      </div>
    </>
  );

  const renderAiMemo = () => (
    <>
      <div className="px-4 py-2.5 border-b flex items-center gap-2 flex-shrink-0"
           style={{ borderColor: 'var(--border)' }}>
        <DragGrip onMouseDown={(e) => startDrag(e, 'ai_memo')} />
        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-2)' }}>
          AI Analyst Memo
        </span>
        {(() => {
          const d = DEF_STYLE[aiMemo!.defensibility];
          return d ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border ml-auto"
                  style={{ background: d.bg, borderColor: d.border, color: d.text }}>
              {aiMemo!.defensibility.replace(/_/g, ' ')}
            </span>
          ) : null;
        })()}
      </div>
      <div className="p-3 space-y-2">
        {parseMemo(aiMemo!.memo).map((sec) => (
          <div key={sec.title} className="rounded-lg border p-3"
               style={{ borderColor: 'var(--border)', background: 'var(--bg-panel)' }}>
            <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5"
               style={{ color: 'var(--brand)' }}>{sec.title}</p>
            <p className="text-[11px] leading-relaxed whitespace-pre-wrap"
               style={{ color: 'var(--text-1)' }}>{sec.body}</p>
          </div>
        ))}
      </div>
    </>
  );

  const renderDownloads = () => (
    <>
      <div className="px-4 py-2.5 border-b flex items-center gap-2 flex-shrink-0"
           style={{ borderColor: 'var(--border)' }}>
        <DragGrip onMouseDown={(e) => startDrag(e, 'downloads')} />
        <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-2)' }}>
          Downloads
        </span>
      </div>
      <div className="p-3 flex gap-3 flex-wrap">
        {excelUrl && (
          <a href={`http://localhost:8001${excelUrl}`} download={excelFilename ?? 'report.xlsx'}
             className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-opacity hover:opacity-70"
             style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}>
            📊 {excelFilename ?? 'report.xlsx'} <span className="opacity-50">↓</span>
          </a>
        )}
        {auditUrl && (
          <a href={`http://localhost:8001${auditUrl}`} download
             className="flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-opacity hover:opacity-70"
             style={{ background: '#eff6ff', borderColor: '#bfdbfe', color: '#1e40af' }}>
            📋 audit.json <span className="opacity-50">↓</span>
          </a>
        )}
      </div>
    </>
  );

  const SECTION_CONTENT: Record<SectionId, { visible: boolean; render: () => React.ReactNode }> = {
    flags:     { visible: !!indicatorFlags, render: renderFlags },
    summary:   { visible: !!summaryOutput,  render: renderSummary },
    ai_memo:   { visible: !!aiMemo,         render: renderAiMemo },
    downloads: { visible: !!(excelUrl || auditUrl), render: renderDownloads },
  };

  return (
    <div className="w-full h-full flex flex-col"
         style={{ background: 'var(--bg-panel)', borderColor: 'var(--border)' }}>

      {/* Tab bar */}
      <div className="flex items-center border-b flex-shrink-0" style={{ borderColor: 'var(--border)' }}>
        {(['log', 'results'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)}
                  className="px-4 py-2 text-[11px] font-semibold border-b-2 transition-colors"
                  style={{
                    borderColor: tab === t ? 'var(--brand)' : 'transparent',
                    color:       tab === t ? 'var(--brand)' : 'var(--text-3)',
                  }}>
            {t === 'log' ? 'Pipeline Log' : 'Results'}
            {t === 'results' && hasResults && (
              <span className="ml-1.5 w-1.5 h-1.5 rounded-full inline-block align-middle"
                    style={{ background: 'var(--brand)' }} />
            )}
          </button>
        ))}
        <div className="flex-1" />
        {isRunning && (
          <span className="text-[10px] px-3 font-medium animate-pulse" style={{ color: '#f59e0b' }}>
            ● running
          </span>
        )}
        {ds && disposition && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full border text-[10px] font-bold mr-3"
               style={{ background: ds.bg, borderColor: ds.border, color: ds.text }}>
            <span className="w-2 h-2 rounded-full" style={{ background: ds.dot }} />
            {disposition}
            {flagCount !== null && <span className="opacity-60">· {flagCount} flags</span>}
          </div>
        )}
      </div>

      {/* Pipeline Log tab */}
      {tab === 'log' && (
        <div className="flex-1 overflow-y-auto px-4 py-2 font-mono text-[11px] space-y-0.5">
          {executionLog.length === 0 && !isRunning ? (
            <p className="text-center mt-6 text-sm" style={{ color: 'var(--text-3)' }}>
              Pipeline log will appear here when you run the workflow
            </p>
          ) : executionLog.map((entry, i) => (
            <div key={i} className="flex items-start gap-2">
              <span className="w-16 flex-shrink-0 tabular-nums" style={{ color: 'var(--text-3)' }}>
                {new Date(entry.ts).toISOString().slice(11, 19)}
              </span>
              <span style={{ color: STATUS_CLR[entry.status] ?? 'var(--text-2)' }}>
                {STATUS_ICON[entry.status]}
              </span>
              <span style={{ color: 'var(--text-2)' }}>{entry.label}</span>
              {entry.output && entry.status === 'done' && (
                <span className="truncate" style={{ color: 'var(--text-3)' }}>
                  — {Object.entries(entry.output)
                      .filter(([k]) => k !== 'orders' && k !== 'trades')
                      .slice(0, 2)
                      .map(([k, v]) => `${k}=${String(v).slice(0, 20)}`)
                      .join(', ')}
                </span>
              )}
              {entry.error && <span style={{ color: '#ef4444' }}>{entry.error}</span>}
            </div>
          ))}
        </div>
      )}

      {/* Results tab — draggable + resizable section cards */}
      {tab === 'results' && (
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
          {!hasResults && (
            <p className="text-center text-sm mt-6" style={{ color: 'var(--text-3)' }}>
              Results will appear here as nodes complete
            </p>
          )}

          {order.map((id) => {
            const section = SECTION_CONTENT[id];
            if (!section.visible) return null;
            return (
              <div key={id} data-section-id={id} data-drag-over={dragOverId === id ? 'true' : undefined}>
                <SectionCard
                  id={id}
                  height={heights[id]}
                  isDragOver={dragOverId === id}
                  onDragOver={(hovered) => setDragOverId(hovered)}
                  onDrop={handleDrop}
                  onDragLeave={() => setDragOverId(null)}
                  onHeightChange={handleHeightChange}
                >
                  {section.render()}
                </SectionCard>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
