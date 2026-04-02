import { memo } from 'react';
import { Handle, Position } from '@xyflow/react';
import { useWorkflowStore } from '../../store/workflowStore';
import { NODE_TYPE_DEFS } from '../../data/nodeTypes';

interface NodeData {
  type: string;
  label: string;
  category: string;
  colour: string;
  config: Record<string, unknown>;
}

const STATUS_RING: Record<string, string> = {
  idle:    '',
  running: 'ring-2 ring-yellow-400 ring-offset-0',
  done:    'ring-2 ring-emerald-400 ring-offset-0',
  error:   'ring-2 ring-red-400 ring-offset-0',
};

const CATEGORY_ICON: Record<string, string> = {
  trigger:   '⚡',
  collector: '📥',
  extractor: '🔬',
  analyser:  '📊',
  filter:    '🔀',
  output:    '📤',
  utility:   '🌐',
};

export const SurveillanceNode = memo(({ id, data, selected }: {
  id: string;
  data: NodeData;
  selected?: boolean;
}) => {
  const status        = useWorkflowStore((s) => s.nodeStatuses[id] ?? 'idle');
  const output        = useWorkflowStore((s) => s.nodeOutputs[id]);
  const activeAlertId = useWorkflowStore((s) => s.activeAlertId);

  const isTrigger   = data.category === 'trigger';
  const isOutput    = data.category === 'output';
  const alertLoaded = isTrigger && !!activeAlertId;

  const typeDef = NODE_TYPE_DEFS.find((d) => d.type === data.type);

  const configPreview = Object.entries(data.config ?? {})
    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .slice(0, isTrigger ? 4 : 2);

  const isWarnNoData = output?.status === 'WARN_NO_DATA';

  /* colour-coded dot per status */
  const dotColour = {
    idle:    '#94a3b8',
    running: '#f59e0b',
    done:    '#10b981',
    error:   '#ef4444',
  }[status] ?? '#94a3b8';

  return (
    <div
      className={`relative rounded-xl cursor-pointer shadow-sm transition-all duration-150 ${STATUS_RING[status]}`}
      style={{
        minWidth: 176,
        maxWidth: 216,
        background: 'var(--bg-panel)',
        border: `1px solid ${
          selected      ? data.colour :
          alertLoaded   ? data.colour + '80' :
          'var(--border)'
        }`,
        boxShadow: selected
          ? `0 0 0 2px ${data.colour}40, 0 4px 16px rgba(0,0,0,0.12)`
          : '0 2px 8px rgba(0,0,0,0.06)',
      }}
    >
      {/* Accent bar */}
      <div className="h-[3px] rounded-t-xl" style={{ background: data.colour }} />

      {/* Alert badge on trigger */}
      {alertLoaded && status === 'idle' && (
        <div className="mx-2.5 mt-2 flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[9px] font-semibold"
             style={{ background: data.colour + '18', color: data.colour }}>
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: data.colour }} />
          {activeAlertId}
        </div>
      )}

      {/* Header */}
      <div className="px-3 pt-2 pb-1.5 flex items-center gap-2">
        <span className="text-sm leading-none">{CATEGORY_ICON[data.category] ?? '▪'}</span>
        <span className="text-[12px] font-semibold flex-1 truncate leading-tight"
              style={{ color: 'var(--text-1)' }}>
          {data.label}
        </span>
        {/* Status dot */}
        <span className="w-2 h-2 rounded-full flex-shrink-0 transition-colors"
              style={{ background: dotColour, boxShadow: status === 'running' ? `0 0 6px ${dotColour}` : 'none' }} />
      </div>

      {/* Description (idle only) */}
      {typeDef?.description && status === 'idle' && (
        <p className="mx-3 mb-1.5 text-[9px] leading-snug line-clamp-2" style={{ color: 'var(--text-3)' }}>
          {typeDef.description}
        </p>
      )}

      {/* Config preview */}
      {configPreview.length > 0 && status === 'idle' && (
        <div className="mx-2.5 mb-2 px-2 py-1.5 rounded-lg border"
             style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
          {configPreview.map(([k, v]) => (
            <div key={k} className="flex gap-1 truncate items-center">
              <span className="text-[9px] flex-shrink-0" style={{ color: 'var(--text-3)' }}>{k}:</span>
              <span className="text-[9px] font-mono font-medium truncate" style={{ color: 'var(--text-2)' }}>
                {String(v)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Running state */}
      {status === 'running' && (
        <div className="mx-2.5 mb-2 px-2 py-1.5 rounded-lg border"
             style={{ background: '#fffbeb', borderColor: '#fcd34d' }}>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-yellow-400 animate-pulse" />
            <span className="text-[9px] font-medium text-yellow-700">executing…</span>
          </div>
        </div>
      )}

      {/* WARN: no data */}
      {isWarnNoData && status === 'done' && (
        <div className="mx-2.5 mb-2 px-2 py-1.5 rounded-lg border"
             style={{ background: '#fff7ed', borderColor: '#fed7aa' }}>
          <span className="text-[9px] font-semibold text-orange-700">⚠ No data — check trader_id</span>
        </div>
      )}

      {/* Done: output preview */}
      {output && status === 'done' && !isWarnNoData && (
        <div className="mx-2.5 mb-2 px-2 py-1.5 rounded-lg border"
             style={{ background: '#ecfdf5', borderColor: '#a7f3d0' }}>
          {Object.entries(output)
            .filter(([k]) => !['orders','trades','comms','snapshots','order_records','book_records','warning'].includes(k))
            .slice(0, 4)
            .map(([k, v]) => (
              <div key={k} className="flex gap-1 truncate">
                <span className="text-[9px] text-emerald-700 flex-shrink-0">{k}:</span>
                <span className="text-[9px] font-mono font-semibold text-emerald-900 truncate">
                  {String(v).slice(0, 28)}
                </span>
              </div>
            ))}
        </div>
      )}

      {/* Error state */}
      {status === 'error' && (
        <div className="mx-2.5 mb-2 px-2 py-1.5 rounded-lg border"
             style={{ background: '#fef2f2', borderColor: '#fca5a5' }}>
          <span className="text-[9px] font-semibold text-red-700">error — see pipeline log</span>
        </div>
      )}

      {/* Handles */}
      {!isTrigger && (
        <Handle type="target" position={Position.Left}
          style={{ background: 'var(--bg-panel)', border: '2px solid var(--border-md)', width: 10, height: 10 }} />
      )}
      {!isOutput && (
        <Handle type="source" position={Position.Right}
          style={{ background: data.colour, border: `2px solid ${data.colour}`, width: 10, height: 10 }} />
      )}
    </div>
  );
});

SurveillanceNode.displayName = 'SurveillanceNode';
