import { useEffect, useState, useCallback, useRef } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { WorkflowToolbar } from './components/WorkflowToolbar';
import { LeftSidebar }     from './components/LeftSidebar';
import { WorkflowCanvas }  from './components/WorkflowCanvas';
import { PropertiesPanel } from './components/PropertiesPanel';
import { ExecutionLog }    from './components/ExecutionLog';
import { useWorkflowStore } from './store/workflowStore';
import type { NodeStatus }  from './store/workflowStore';

/* ── Theme ─────────────────────────────────────────────────────────────── */
function useTheme() {
  const [dark, setDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('dbsherpa-theme');
    return saved ? saved === 'dark' : true; // default dark
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('dbsherpa-theme', dark ? 'dark' : 'light');
  }, [dark]);

  return { dark, toggle: () => setDark((d) => !d) };
}

/* ── Panel resize divider ───────────────────────────────────────────────── */
function PanelDivider({
  direction, onDrag,
}: {
  direction: 'vertical' | 'horizontal';
  onDrag: (delta: number) => void;
}) {
  const isV    = direction === 'vertical';
  const lastPos = useRef(0);

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    lastPos.current = isV ? e.clientX : e.clientY;

    const onMove = (mv: MouseEvent) => {
      const curr  = isV ? mv.clientX : mv.clientY;
      onDrag(curr - lastPos.current);
      lastPos.current = curr;
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    document.body.style.cursor     = isV ? 'col-resize' : 'row-resize';
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
  }, [isV, onDrag]);

  return (
    <div
      onMouseDown={onMouseDown}
      className={`flex-shrink-0 flex items-center justify-center group z-10 ${
        isV ? 'w-[5px] cursor-col-resize' : 'h-[5px] cursor-row-resize'
      }`}
      style={{ background: 'var(--border)' }}
    >
      <div
        className={`rounded-full opacity-0 group-hover:opacity-100 transition-all duration-150 ${
          isV ? 'w-[3px] h-10' : 'h-[3px] w-10'
        }`}
        style={{ background: 'var(--brand)' }}
      />
    </div>
  );
}

/* ── App ────────────────────────────────────────────────────────────────── */
export default function App() {
  const { dark, toggle } = useTheme();

  // Panel sizes
  const [leftW,    setLeftW]    = useState(256);
  const [rightW,   setRightW]   = useState(320);
  const [bottomH,  setBottomH]  = useState(300);

  const {
    nodes, edges,
    setRunning, setNodeStatus, setNodeOutput, setNodeInput, appendLog,
    setResult, setIndicatorFlags, setSummaryOutput, setAiMemo,
    setExcelUrl, setAuditUrl, resetExecution, saveRunToHistory,
    loadNodeCatalog, loadAlerts,
  } = useWorkflowStore();

  useEffect(() => {
    loadNodeCatalog();
    loadAlerts();
  }, []);

  /* ── Workflow execution ─────────────────────────────────────────────── */
  const handleRun = useCallback(async () => {
    if (nodes.length === 0) return;
    resetExecution();
    setRunning(true);

    try {
      const res = await fetch('/api/workflow/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nodes, edges }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { detail?: string }).detail ?? `HTTP ${res.status}`);
      }

      const reader  = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const raw = line.slice(6).trim();
          if (raw === '[DONE]') { setRunning(false); break; }
          try { handleEvent(JSON.parse(raw)); } catch { /* ignore */ }
        }
      }
    } catch (err) {
      console.error('Execution error:', err);
    } finally {
      setRunning(false);
    }
  }, [nodes, edges]);

  const handleEvent = (event: Record<string, unknown>) => {
    const type   = event.type as string;
    const nodeId = event.node_id as string | undefined;
    const label  = (event.label as string) ?? nodeId ?? '';

    if (type === 'node_start' && nodeId) {
      setNodeStatus(nodeId, 'running' as NodeStatus);
      appendLog({ nodeId, label, status: 'running', ts: Date.now() });
    }

    if (type === 'node_complete' && nodeId) {
      const output         = (event.output as Record<string, unknown>) ?? {};
      const inputsSnapshot = (event.inputs_snapshot as Record<string, unknown>) ?? {};
      setNodeStatus(nodeId, 'done' as NodeStatus);
      setNodeOutput(nodeId, output);
      if (Object.keys(inputsSnapshot).length > 0) setNodeInput(nodeId, inputsSnapshot);
      appendLog({ nodeId, label, status: 'done', output, ts: Date.now() });

      const ntype = _inferNodeType(label);
      if (ntype === 'indicator_filter') {
        const flags = output.flags as Record<string, boolean> | undefined;
        const count = output.flag_count as number | undefined;
        if (flags) setIndicatorFlags(flags, count ?? 0);
      }
      if (ntype === 'summary_builder' || ntype === 'combined_summary') {
        setSummaryOutput({
          order_lifecycle_sentence: output.order_lifecycle_sentence as string | undefined,
          trade_metrics_sentence:   output.trade_metrics_sentence   as string | undefined,
          market_summary:           output.market_summary           as string | undefined,
          comms_summary:            output.comms_summary            as string | undefined,
          combined_summary:         output.combined_summary         as string | undefined,
        });
      }
      if (ntype === 'order_summary' && output.order_summary) {
        setSummaryOutput({ order_lifecycle_sentence: output.order_summary as string });
      }
      if (ntype === 'trade_summary' && output.trade_summary) {
        setSummaryOutput({ trade_metrics_sentence: output.trade_summary as string });
      }
      if (ntype === 'market_summary' && output.market_summary) {
        setSummaryOutput({ market_summary: output.market_summary as string });
      }
      if (ntype === 'comms_summary' && output.comms_summary) {
        setSummaryOutput({ comms_summary: output.comms_summary as string });
      }
      if (ntype === 'ai_summary') {
        const memo = output.memo as string | undefined;
        if (memo) setAiMemo({ memo, defensibility: (output.defensibility as string) ?? 'DEFENSIBLE' });
      }
      if (ntype === 'excel_builder') {
        const url  = output.excel_url as string | undefined;
        if (url) setExcelUrl(url, (output.filename as string) ?? 'report.xlsx');
      }
      if (ntype === 'audit_record') {
        const path = output.audit_path as string | undefined;
        if (path) setAuditUrl(`/files/${path.split('/').pop()}`);
      }
    }

    if (type === 'node_error' && nodeId) {
      setNodeStatus(nodeId, 'error' as NodeStatus);
      appendLog({ nodeId, label, status: 'error', error: event.error as string, ts: Date.now() });
    }

    if (type === 'workflow_done') {
      setResult(event.disposition as string, event.flag_count as number);
      saveRunToHistory('FX Front-Running');
    }
  };

  return (
    <div className="flex flex-col h-screen overflow-hidden"
         style={{ background: 'var(--bg-canvas)', color: 'var(--text-1)' }}>
      <WorkflowToolbar onRun={handleRun} dark={dark} onToggleTheme={toggle} />

      {/* Middle row: sidebar | divider | canvas | divider | properties */}
      <div className="flex overflow-hidden min-h-0" style={{ flex: 1, minHeight: 0 }}>

        {/* Left sidebar — resizable */}
        <div className="flex-shrink-0 overflow-hidden" style={{ width: leftW }}>
          <LeftSidebar />
        </div>

        <PanelDivider
          direction="vertical"
          onDrag={(dx) => setLeftW((w) => Math.max(160, Math.min(480, w + dx)))}
        />

        {/* Canvas — fills remaining space */}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          <ReactFlowProvider>
            <WorkflowCanvas />
          </ReactFlowProvider>
        </div>

        <PanelDivider
          direction="vertical"
          onDrag={(dx) => setRightW((w) => Math.max(200, Math.min(700, w - dx)))}
        />

        {/* Properties panel — resizable */}
        <div className="flex-shrink-0 overflow-hidden" style={{ width: rightW }}>
          <PropertiesPanel />
        </div>
      </div>

      {/* Horizontal divider above bottom panel */}
      <PanelDivider
        direction="horizontal"
        onDrag={(dy) => setBottomH((h) => Math.max(100, Math.min(600, h - dy)))}
      />

      {/* Bottom log/results — resizable */}
      <div className="flex-shrink-0 overflow-hidden" style={{ height: bottomH }}>
        <ExecutionLog />
      </div>
    </div>
  );
}

const LABEL_TO_TYPE: Record<string, string> = {
  'indicator filter':    'indicator_filter',
  'routing engine':      'routing_engine',
  'summary builder':     'summary_builder',
  'combined summary':    'combined_summary',
  'order summary':       'order_summary',
  'trade summary':       'trade_summary',
  'market summary':      'market_summary',
  'market data summary': 'market_summary',
  'comms summary':       'comms_summary',
  'data quality filter': 'data_quality_filter',
  'ai summary (gemini)': 'ai_summary',
  'excel builder':       'excel_builder',
  'audit record':        'audit_record',
};
function _inferNodeType(label: string): string {
  return LABEL_TO_TYPE[label.toLowerCase()] ?? label.toLowerCase().replace(/\s+/g, '_');
}
