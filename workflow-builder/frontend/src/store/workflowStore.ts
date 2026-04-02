import { create } from 'zustand';
import { addEdge, applyNodeChanges, applyEdgeChanges } from '@xyflow/react';
import type { Node, Edge, NodeChange, EdgeChange, Connection } from '@xyflow/react';
import { NODE_TYPE_DEFS } from '../data/nodeTypes';
import type { NodeTypeDef } from '../data/nodeTypes';

const HISTORY_KEY = 'surveillance_run_history';
const MAX_HISTORY = 10;

export interface AlertDef {
  alert_id:             string;
  alert_type:           string;
  scenario_label:       string;
  trader_id:            string;
  trader_name:          string;
  desk:                 string;
  instrument:           string;
  book:                 string;
  start_time:           string;
  end_time:             string;
  window_minutes:       number;
  severity:             'HIGH' | 'LOW';
  flag_count:           number;
  description:          string;
  expected_disposition: 'ESCALATE' | 'HUMAN REVIEW' | 'CLOSE';
  payload:              Record<string, string | number>;
}

// Shape returned by /api/node-types — basic fields only
export interface ApiNodeDef {
  type:        string;
  label:       string;
  category:    string;
  colour:      string;
  description: string;
  inputs:      string[];
  outputs:     string[];
  config:      { key: string; label: string; type: string; default: unknown; options?: string[] }[];
}

// Merge API node with local TypeScript extras (inputSchema, outputSchema, queryTemplate)
function _merge(apiNodes: ApiNodeDef[]): NodeTypeDef[] {
  return apiNodes.map((apiNode) => {
    const local = NODE_TYPE_DEFS.find((d) => d.type === apiNode.type);
    return {
      ...apiNode,
      category:      apiNode.category as NodeTypeDef['category'],
      inputSchema:   local?.inputSchema   ?? [],
      outputSchema:  local?.outputSchema  ?? [],
      queryTemplate: local?.queryTemplate ?? '',
    } as NodeTypeDef;
  });
}

export type NodeStatus = 'idle' | 'running' | 'done' | 'error';

export interface LogEntry {
  nodeId: string;
  label: string;
  status: NodeStatus;
  output?: Record<string, unknown>;
  error?: string;
  ts: number;
}

export interface AiMemo {
  memo: string;
  defensibility: string;
}

export interface SummaryOutput {
  order_lifecycle_sentence?: string;
  trade_metrics_sentence?: string;
  market_summary?: string;
  comms_summary?: string;
  combined_summary?: string;
}

// A result card appears in the Results panel as each output node completes
export interface ResultCard {
  id: string;
  nodeType: string;
  label: string;
  ts: number;
  data: Record<string, unknown>;
}

export interface RunHistoryEntry {
  id: string;
  ts: number;
  label: string;          // template label or "Custom"
  disposition: string;
  flagCount: number;
  durationMs: number;
  nodeOutputs: Record<string, Record<string, unknown>>;
  excelFilename: string | null;
}

interface WorkflowStore {
  nodes: Node[];
  edges: Edge[];
  selectedNodeId: string | null;
  nodeStatuses: Record<string, NodeStatus>;
  nodeOutputs: Record<string, Record<string, unknown>>;
  nodeInputs: Record<string, Record<string, unknown>>;   // inputs_snapshot per node
  executionLog: LogEntry[];
  isRunning: boolean;
  runStartTs: number | null;

  // Rich result fields — populated as specific nodes complete
  disposition: string | null;
  flagCount: number | null;
  indicatorFlags: Record<string, boolean> | null;
  summaryOutput: SummaryOutput | null;
  aiMemo: AiMemo | null;
  excelUrl: string | null;
  excelFilename: string | null;
  auditUrl: string | null;
  resultCards: ResultCard[];

  // Run history (persisted to localStorage)
  runHistory: RunHistoryEntry[];
  historyOpen: boolean;

  // Node catalog loaded from backend API (single source of truth)
  nodeCatalog: NodeTypeDef[];
  catalogLoaded: boolean;

  // Alert queue loaded from backend
  alerts: AlertDef[];
  activeAlertId: string | null;

  setNodes: (nodes: Node[]) => void;
  setEdges: (edges: Edge[]) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (connection: Connection) => void;
  selectNode: (id: string | null) => void;
  updateNodeConfig:    (id: string, config: Record<string, unknown>) => void;
  updateNodeApiConfig: (id: string, apiConfig: Record<string, unknown>) => void;

  loadTemplate: (nodes: Node[], edges: Edge[]) => void;
  clearCanvas: () => void;

  setNodeStatus: (id: string, status: NodeStatus) => void;
  setNodeOutput: (id: string, output: Record<string, unknown>) => void;
  setNodeInput:  (id: string, inputs: Record<string, unknown>) => void;
  appendLog: (entry: LogEntry) => void;
  setRunning: (v: boolean) => void;
  setResult: (disposition: string, flagCount: number) => void;
  setIndicatorFlags: (flags: Record<string, boolean>, count: number) => void;
  setSummaryOutput: (s: SummaryOutput) => void;
  setAiMemo: (m: AiMemo) => void;
  setExcelUrl: (url: string, filename: string) => void;
  setAuditUrl: (url: string) => void;
  pushResultCard: (card: ResultCard) => void;
  resetExecution: () => void;
  saveRunToHistory: (label: string) => void;
  loadRun: (id: string) => void;
  setHistoryOpen: (v: boolean) => void;
  loadNodeCatalog: () => Promise<void>;
  loadAlerts: () => Promise<void>;
  loadAlert: (alertId: string) => void;
}

const EXECUTION_RESET = {
  nodeStatuses:  {} as Record<string, NodeStatus>,
  nodeOutputs:   {} as Record<string, Record<string, unknown>>,
  nodeInputs:    {} as Record<string, Record<string, unknown>>,
  executionLog:  [] as LogEntry[],
  isRunning:     false,
  runStartTs:    null as number | null,
  disposition:   null,
  flagCount:     null,
  indicatorFlags: null,
  summaryOutput: null,
  aiMemo:        null,
  excelUrl:      null,
  excelFilename: null,
  auditUrl:      null,
  resultCards:   [] as ResultCard[],
};

function _loadHistory(): RunHistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
  } catch { return []; }
}

function _saveHistory(history: RunHistoryEntry[]) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch { /* quota */ }
}

export const useWorkflowStore = create<WorkflowStore>((set, get) => ({
  nodes: [],
  edges: [],
  selectedNodeId: null,
  runHistory:     _loadHistory(),
  historyOpen:    false,
  nodeCatalog:    NODE_TYPE_DEFS,   // start with local defs, replaced when API responds
  catalogLoaded:  false,
  alerts:         [],
  activeAlertId:  null,
  ...EXECUTION_RESET,

  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),

  onNodesChange: (changes) =>
    set((s) => ({ nodes: applyNodeChanges(changes, s.nodes) })),

  onEdgesChange: (changes) =>
    set((s) => ({ edges: applyEdgeChanges(changes, s.edges) })),

  onConnect: (connection) =>
    set((s) => ({ edges: addEdge({ ...connection, type: 'smoothstep' }, s.edges) })),

  selectNode: (id) => set({ selectedNodeId: id }),

  updateNodeConfig: (id, config) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id
          ? { ...n, data: { ...n.data, config: { ...(n.data.config as object), ...config } } }
          : n
      ),
    })),

  updateNodeApiConfig: (id, apiConfig) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id
          ? { ...n, data: { ...n.data, api_config: { ...((n.data.api_config as object) ?? {}), ...apiConfig } } }
          : n
      ),
    })),

  loadTemplate: (nodes, edges) =>
    set({ nodes, edges, selectedNodeId: null, ...EXECUTION_RESET }),

  clearCanvas: () =>
    set({ nodes: [], edges: [], selectedNodeId: null, ...EXECUTION_RESET }),

  setNodeStatus: (id, status) =>
    set((s) => ({ nodeStatuses: { ...s.nodeStatuses, [id]: status } })),

  setNodeOutput: (id, output) =>
    set((s) => ({ nodeOutputs: { ...s.nodeOutputs, [id]: output } })),

  setNodeInput: (id, inputs) =>
    set((s) => ({ nodeInputs: { ...s.nodeInputs, [id]: inputs } })),

  appendLog: (entry) =>
    set((s) => ({ executionLog: [...s.executionLog, entry] })),

  setRunning: (v) => set((s) => ({
    isRunning: v,
    runStartTs: v ? Date.now() : s.runStartTs,
  })),

  setResult: (disposition, flagCount) => set({ disposition, flagCount }),

  setIndicatorFlags: (flags, count) => set({ indicatorFlags: flags, flagCount: count }),

  setSummaryOutput: (s) => set((prev) => ({ summaryOutput: { ...prev.summaryOutput, ...s } })),

  setAiMemo: (m) => set({ aiMemo: m }),

  setExcelUrl: (url, filename) => set({ excelUrl: url, excelFilename: filename }),

  setAuditUrl: (url) => set({ auditUrl: url }),

  pushResultCard: (card) =>
    set((s) => ({ resultCards: [...s.resultCards, card] })),

  resetExecution: () => set(EXECUTION_RESET),

  saveRunToHistory: (label) => {
    const s = get();
    if (!s.disposition) return;
    const entry: RunHistoryEntry = {
      id:           crypto.randomUUID(),
      ts:           Date.now(),
      label,
      disposition:  s.disposition,
      flagCount:    s.flagCount ?? 0,
      durationMs:   s.runStartTs ? Date.now() - s.runStartTs : 0,
      nodeOutputs:  s.nodeOutputs,
      excelFilename: s.excelFilename,
    };
    const next = [entry, ...s.runHistory].slice(0, MAX_HISTORY);
    _saveHistory(next);
    set({ runHistory: next });
  },

  loadRun: (id) => {
    const s   = get();
    const run = s.runHistory.find((r) => r.id === id);
    if (!run) return;
    // Restore execution results from history — keep canvas as-is
    set({
      nodeOutputs:   run.nodeOutputs,
      disposition:   run.disposition,
      flagCount:     run.flagCount,
      excelFilename: run.excelFilename,
      excelUrl:      run.excelFilename ? `/files/${run.excelFilename}` : null,
      // Restore indicator flags if present in nodeOutputs
      indicatorFlags: Object.values(run.nodeOutputs).find((o) => o.flags != null)?.flags as Record<string, boolean> ?? null,
      summaryOutput: Object.values(run.nodeOutputs).find((o) => o.order_lifecycle_sentence != null) as SummaryOutput ?? null,
      aiMemo: (() => {
        const ao = Object.values(run.nodeOutputs).find((o) => o.memo != null);
        return ao ? { memo: ao.memo as string, defensibility: ao.defensibility as string } : null;
      })(),
    });
  },

  setHistoryOpen: (v) => set({ historyOpen: v }),

  loadNodeCatalog: async () => {
    try {
      const res  = await fetch('/api/node-types');
      const data = await res.json();
      const apiNodes: ApiNodeDef[] = data.nodes ?? [];
      if (apiNodes.length > 0) {
        set({ nodeCatalog: _merge(apiNodes), catalogLoaded: true });
      }
    } catch {
      // keep local NODE_TYPE_DEFS as fallback
    }
  },

  loadAlerts: async () => {
    try {
      const res  = await fetch('/api/alerts');
      const data = await res.json();
      set({ alerts: data.alerts ?? [] });
    } catch { /* silent fail */ }
  },

  loadAlert: (alertId) => {
    const { alerts, nodes } = get();
    const alert = alerts.find((a) => a.alert_id === alertId);
    if (!alert) return;

    // Find the trigger node on canvas (type === 'trigger')
    const triggerNode = nodes.find((n) => (n.data as Record<string, unknown>).type === 'trigger');
    if (!triggerNode) return;

    // Pre-populate trigger config with alert context
    set((s) => ({
      activeAlertId: alertId,
      ...EXECUTION_RESET,
      nodes: s.nodes.map((n) =>
        n.id === triggerNode.id
          ? {
              ...n,
              data: {
                ...n.data,
                config: {
                  alert_id:       alert.alert_id,
                  alert_type:     alert.alert_type,
                  trader_id:      alert.trader_id,
                  instrument:     alert.instrument,
                  window_minutes: alert.window_minutes,
                },
              },
            }
          : n
      ),
    }));
  },
}));
