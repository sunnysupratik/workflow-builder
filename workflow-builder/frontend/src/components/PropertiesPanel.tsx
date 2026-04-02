import { useState, useEffect } from 'react';
import { useWorkflowStore } from '../store/workflowStore';
import type { SchemaField } from '../data/nodeTypes';

type PanelTab = 'config' | 'query' | 'schema' | 'output' | 'dataflow';

// ── Default API endpoints per node type ──────────────────────────────────────
const NODE_DEFAULT_ENDPOINT: Record<string, { endpoint: string; params: Record<string,string> }> = {
  order_collector:         { endpoint: 'http://localhost:8001/api/data/orders',  params: { trader_id: '', instrument: '', limit: '50' } },
  book_collector:          { endpoint: 'http://localhost:8001/api/data/trades',  params: { trader_id: '', instrument: '', limit: '50' } },
  market_collector:        { endpoint: 'http://localhost:8001/api/data/market',  params: { instrument: '', tenor: '', limit: '100' } },
  comms_collector:         { endpoint: 'http://localhost:8001/api/data/comms',   params: { trader_id: '', limit: '50' } },
  fi_auction_collector:    { endpoint: 'http://localhost:8001/api/data/orders',  params: { instrument: '', tenor: '', limit: '20' } },
  counterparty_collector:  { endpoint: 'http://localhost:8001/api/data/trades',  params: { trader_id: '', limit: '20' } },
};

const TYPE_COLOUR_VARS: Record<string, string> = {
  string:   '#38bdf8',
  number:   '#fbbf24',
  boolean:  '#a78bfa',
  object:   '#2dd4bf',
  array:    '#fb923c',
  datetime: '#fb7185',
};

function renderSchemaPreview(fields: SchemaField[]): string {
  const PH: Record<string, string> = {
    string: '"…"', number: '0', boolean: 'false',
    object: '{ … }', array: '[ … ]', datetime: '"2024-01-15T09:00:00Z"',
  };
  const lines = fields.map((f) => {
    const key  = f.name.replace('[]', '');
    const val  = f.name.endsWith('[]') || f.type === 'array'
      ? `[ /* ${f.description} */ ]`
      : PH[f.type] ?? '"…"';
    return `  "${key}": ${val}${f.required ? '  // required' : ''}`;
  });
  return `{\n${lines.join(',\n')}\n}`;
}

function SchemaTable({ fields, title, accentColor }: {
  fields: SchemaField[]; title: string; accentColor: string;
}) {
  if (!fields.length) return <p className="text-[10px] italic px-1" style={{ color: 'var(--text-3)' }}>None</p>;
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accentColor }}>{title}</p>
      <div className="space-y-1">
        {fields.map((f) => (
          <div key={f.name} className="rounded px-2 py-1.5 border"
               style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border)' }}>
            <div className="flex items-center gap-1.5 flex-wrap">
              <code className="text-[11px] font-mono" style={{ color: 'var(--text-1)' }}>{f.name}</code>
              <span className="text-[9px] font-bold uppercase px-1 py-0.5 rounded"
                    style={{
                      color: TYPE_COLOUR_VARS[f.type] ?? 'var(--text-3)',
                      background: 'var(--bg-hover)',
                    }}>{f.type}</span>
              {f.required && <span className="text-[9px] font-bold" style={{ color: '#ef4444' }}>required</span>}
            </div>
            <p className="text-[10px] mt-0.5 leading-snug" style={{ color: 'var(--text-3)' }}>{f.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

interface Param { key: string; value: string; }

interface TestResult {
  status: string;
  http_code?: number;
  rows?: number;
  duration_ms?: number;
  error?: string;
  data?: Record<string, unknown>;
}

// ── Query + API split panel ──────────────────────────────────────────────────
function QueryApiPanel({ nodeId, nodeType, queryTemplate, config }: {
  nodeId: string;
  nodeType: string;
  queryTemplate?: string;
  config: Record<string, unknown>;
}) {
  const { nodes, updateNodeApiConfig } = useWorkflowStore();
  const node       = nodes.find((n) => n.id === nodeId);
  const savedApi   = (node?.data?.api_config as Record<string, unknown>) ?? {};
  const defaults   = NODE_DEFAULT_ENDPOINT[nodeType];

  const [editedQuery, setEditedQuery] = useState(() => {
    if (savedApi.query) return savedApi.query as string;
    if (!queryTemplate) return '';
    return queryTemplate.replace(/\{(\w+)\}/g, (_, k) => String(config[k] ?? `{${k}}`));
  });

  const [apiName,   setApiName]   = useState((savedApi.api_name   as string) ?? 'Data API');
  const [endpoint,  setEndpoint]  = useState((savedApi.endpoint   as string) ?? (defaults?.endpoint ?? ''));
  const [method,    setMethod]    = useState((savedApi.method      as string) ?? 'GET');
  const [params,    setParams]    = useState<Param[]>(() => {
    if (savedApi.params) {
      return Object.entries(savedApi.params as Record<string,string>).map(([key, value]) => ({ key, value }));
    }
    const dp = defaults?.params ?? {};
    return Object.entries(dp).map(([key, value]) => ({
      key,
      value: String(config[key] ?? value),
    }));
  });

  const [testing,    setTesting]    = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  useEffect(() => {
    if (!savedApi.query && queryTemplate) {
      setEditedQuery(queryTemplate.replace(/\{(\w+)\}/g, (_, k) => String(config[k] ?? `{${k}}`)));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(config)]);

  const save = () => {
    const paramsObj = Object.fromEntries(params.map((p) => [p.key, p.value]));
    updateNodeApiConfig(nodeId, {
      api_name: apiName, endpoint, method,
      params: paramsObj, query: editedQuery,
    });
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    save();
    const paramsObj = Object.fromEntries(params.filter((p) => p.key && p.value).map((p) => [p.key, p.value]));
    try {
      const res = await fetch('/api/node/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint, method, params: paramsObj }),
      });
      setTestResult(await res.json());
    } catch (e) {
      setTestResult({ status: 'ERROR', error: String(e) });
    } finally {
      setTesting(false);
    }
  };

  const addParam    = () => setParams((p) => [...p, { key: '', value: '' }]);
  const removeParam = (i: number) => setParams((p) => p.filter((_, idx) => idx !== i));
  const updateParam = (i: number, field: 'key' | 'value', val: string) =>
    setParams((p) => p.map((item, idx) => idx === i ? { ...item, [field]: val } : item));

  const inputStyle = {
    background: 'var(--bg-input)',
    border: '1px solid var(--border-md)',
    color: 'var(--text-1)',
    borderRadius: '6px',
    padding: '4px 8px',
    fontSize: '10px',
    outline: 'none',
    width: '100%',
  } as React.CSSProperties;

  return (
    <div className="flex h-full min-h-0">
      {/* ── Left: SQL / Query editor ── */}
      <div className="flex flex-col" style={{ width: '52%', borderRight: '1px solid var(--border)' }}>
        <div className="px-2 py-1.5 flex items-center justify-between"
             style={{ borderBottom: '1px solid var(--border)' }}>
          <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>SQL / Query</span>
          <span className="text-[9px]" style={{ color: 'var(--text-3)' }}>editable</span>
        </div>
        <textarea
          className="flex-1 resize-none text-[10px] font-mono p-2 focus:outline-none leading-relaxed"
          style={{ background: 'transparent', color: 'var(--text-2)' }}
          value={editedQuery}
          onChange={(e) => setEditedQuery(e.target.value)}
          spellCheck={false}
          placeholder="Enter SQL or query logic..."
        />
      </div>

      {/* ── Right: API config + test ── */}
      <div className="flex flex-col overflow-y-auto" style={{ width: '48%' }}>
        <div className="px-2 py-1.5" style={{ borderBottom: '1px solid var(--border)' }}>
          <span className="text-[9px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>API Configuration</span>
        </div>

        <div className="p-2 space-y-2 flex-1">
          {/* API Name */}
          <div>
            <label className="text-[9px] uppercase tracking-wider block mb-0.5" style={{ color: 'var(--text-3)' }}>API Name</label>
            <input
              value={apiName}
              onChange={(e) => setApiName(e.target.value)}
              onBlur={save}
              style={inputStyle}
              placeholder="e.g. Orders API"
            />
          </div>

          {/* Endpoint + Method */}
          <div>
            <label className="text-[9px] uppercase tracking-wider block mb-0.5" style={{ color: 'var(--text-3)' }}>Endpoint</label>
            <div className="flex gap-1 mt-0.5">
              <select
                value={method}
                onChange={(e) => { setMethod(e.target.value); save(); }}
                style={{ ...inputStyle, width: 'auto' }}
              >
                <option>GET</option>
                <option>POST</option>
              </select>
              <input
                value={endpoint}
                onChange={(e) => setEndpoint(e.target.value)}
                onBlur={save}
                style={{ ...inputStyle, fontFamily: 'monospace', flex: 1 }}
                placeholder="http://..."
              />
            </div>
          </div>

          {/* Params */}
          <div>
            <div className="flex items-center justify-between mb-0.5">
              <label className="text-[9px] uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>Parameters</label>
              <button onClick={addParam} className="text-[9px]" style={{ color: 'var(--brand)' }}>+ Add</button>
            </div>
            <div className="space-y-1">
              {params.map((p, i) => (
                <div key={i} className="flex gap-1 items-center">
                  <input
                    value={p.key}
                    onChange={(e) => updateParam(i, 'key', e.target.value)}
                    onBlur={save}
                    style={{ ...inputStyle, width: '64px', color: '#38bdf8', fontFamily: 'monospace' }}
                    placeholder="key"
                  />
                  <span className="text-[10px]" style={{ color: 'var(--text-3)' }}>=</span>
                  <input
                    value={p.value}
                    onChange={(e) => updateParam(i, 'value', e.target.value)}
                    onBlur={save}
                    style={{ ...inputStyle, flex: 1, color: '#fbbf24', fontFamily: 'monospace' }}
                    placeholder="value"
                  />
                  <button
                    onClick={() => { removeParam(i); save(); }}
                    className="text-[10px] px-0.5 hover:opacity-70"
                    style={{ color: 'var(--text-3)' }}
                  >✕</button>
                </div>
              ))}
            </div>
          </div>

          {/* Test button */}
          <button
            onClick={runTest}
            disabled={testing || !endpoint}
            className="w-full py-1.5 rounded-lg text-[11px] font-semibold transition-colors flex items-center justify-center gap-1.5 disabled:opacity-40"
            style={{ background: 'var(--brand)', color: '#ffffff' }}
          >
            {testing
              ? <><span className="animate-spin">⏳</span> Testing…</>
              : <><span>▶</span> Test Node</>}
          </button>

          {/* Test result */}
          {testResult && (
            <div className="rounded border p-2 text-[10px] font-mono"
                 style={testResult.status === 'OK'
                   ? { borderColor: '#a7f3d0', background: '#ecfdf520' }
                   : { borderColor: '#fca5a5', background: '#fef2f220' }}>
              <div className="flex items-center gap-2 mb-1">
                <span style={{ color: testResult.status === 'OK' ? '#10b981' : '#ef4444' }}>
                  {testResult.status === 'OK' ? '✓' : '✗'} {testResult.status}
                </span>
                {testResult.http_code  && <span style={{ color: 'var(--text-3)' }}>HTTP {testResult.http_code}</span>}
                {testResult.duration_ms != null && <span style={{ color: 'var(--text-3)' }}>{testResult.duration_ms}ms</span>}
                {testResult.rows != null && <span style={{ color: '#10b981' }}>{testResult.rows} rows</span>}
              </div>
              {testResult.error && (
                <p className="text-[9px] break-all" style={{ color: '#ef4444' }}>{testResult.error}</p>
              )}
              {testResult.status === 'OK' && testResult.data && (
                <pre className="text-[9px] overflow-auto max-h-24 mt-1" style={{ color: 'var(--text-2)' }}>
                  {JSON.stringify((testResult.data as Record<string,unknown>).data
                    ? { rows: (testResult.data as Record<string,unknown>).rows, sample: ((testResult.data as Record<string,unknown>).data as unknown[])?.[0] }
                    : testResult.data, null, 2)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Main panel ────────────────────────────────────────────────────────────────
export function PropertiesPanel() {
  const [tab, setTab] = useState<PanelTab>('config');
  const { nodes, selectedNodeId, updateNodeConfig, nodeOutputs, nodeInputs, nodeStatuses, nodeCatalog } = useWorkflowStore();
  const node = nodes.find((n) => n.id === selectedNodeId);

  if (!node) {
    return (
      <aside className="w-full h-full flex flex-col"
             style={{ background: 'var(--bg-panel)', borderLeft: '1px solid var(--border)' }}>
        <div className="px-3 py-3 flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-3)' }}>Properties</p>
        </div>
        <div className="flex-1 flex items-center justify-center p-4">
          <p className="text-xs text-center" style={{ color: 'var(--text-3)' }}>Click a node to inspect it</p>
        </div>
      </aside>
    );
  }

  const data    = node.data as { type: string; label: string; category: string; colour: string; config: Record<string, unknown> };
  const typeDef = nodeCatalog.find((d) => d.type === data.type);
  const output  = nodeOutputs[node.id];
  const inputs  = nodeInputs[node.id];
  const status  = nodeStatuses[node.id] ?? 'idle';

  const handleChange = (key: string, value: string | number) =>
    updateNodeConfig(node.id, { [key]: value });

  const statusStyle = {
    idle:    { background: 'var(--bg-hover)',    color: 'var(--text-3)' },
    running: { background: '#fef3c7',            color: '#92400e' },
    done:    { background: '#d1fae5',            color: '#065f46' },
    error:   { background: '#fee2e2',            color: '#991b1b' },
  }[status] ?? { background: 'var(--bg-hover)', color: 'var(--text-3)' };

  const tabs: { id: PanelTab; label: string }[] = [
    { id: 'config',   label: 'Config'      },
    { id: 'query',    label: 'Query & API' },
    { id: 'dataflow', label: 'Data Flow'   },
    { id: 'schema',   label: 'Schema'      },
    { id: 'output',   label: 'Output'      },
  ];

  return (
    <aside className="w-full h-full flex flex-col overflow-hidden"
           style={{ background: 'var(--bg-panel)', borderLeft: '1px solid var(--border)' }}>

      {/* Header */}
      <div className="px-3 py-2.5 flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        <div className="flex items-center gap-2 mb-1">
          <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: data.colour }} />
          <p className="text-xs font-semibold truncate flex-1" style={{ color: 'var(--text-1)' }}>{data.label}</p>
          <span className="text-[9px] font-medium px-1.5 py-0.5 rounded capitalize"
                style={statusStyle}>
            {status}
          </span>
        </div>
        <span className="inline-block text-[9px] font-semibold px-1.5 py-0.5 rounded uppercase tracking-wider mb-1.5"
              style={{ background: data.colour + '22', color: data.colour }}>
          {data.category}
        </span>
        {typeDef && (
          <p className="text-[11px] leading-snug" style={{ color: 'var(--text-2)' }}>
            {typeDef.description}
          </p>
        )}
      </div>

      {/* Tab bar */}
      <div className="flex flex-shrink-0" style={{ borderBottom: '1px solid var(--border)' }}>
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className="flex-1 py-1.5 text-[10px] font-medium border-b-2 transition-colors"
            style={{
              borderColor: tab === t.id ? 'var(--brand)' : 'transparent',
              color: t.id === 'output' && output
                ? '#10b981'
                : tab === t.id
                  ? 'var(--brand)'
                  : 'var(--text-3)',
            }}
          >
            {t.label}
            {t.id === 'output' && output && (
              <span className="ml-1 w-1.5 h-1.5 rounded-full inline-block align-middle"
                    style={{ background: '#10b981' }} />
            )}
          </button>
        ))}
      </div>

      {/* Tab body */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0">

        {/* CONFIG */}
        {tab === 'config' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {typeDef && typeDef.config.length > 0 ? (
              typeDef.config.map((field) => {
                const val = (data.config?.[field.key] ?? field.default) as string | number;
                return (
                  <div key={field.key}>
                    <label className="block text-[11px] mb-0.5 font-medium" style={{ color: 'var(--text-2)' }}>
                      {field.label}
                    </label>
                    {field.type === 'select' ? (
                      <select
                        value={String(val)}
                        onChange={(e) => handleChange(field.key, e.target.value)}
                        className="w-full rounded px-2 py-1 text-[11px] focus:outline-none"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-md)',
                          color: 'var(--text-1)',
                        }}
                      >
                        {field.options?.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    ) : (
                      <input
                        type={field.type}
                        value={String(val)}
                        onChange={(e) => handleChange(field.key, field.type === 'number' ? Number(e.target.value) : e.target.value)}
                        className="w-full rounded px-2 py-1 text-[11px] font-mono focus:outline-none"
                        style={{
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-md)',
                          color: 'var(--text-1)',
                        }}
                      />
                    )}
                  </div>
                );
              })
            ) : (
              <p className="text-[11px] italic text-center py-4" style={{ color: 'var(--text-3)' }}>
                No configuration fields
              </p>
            )}
            {typeDef && (typeDef.inputs.length > 0 || typeDef.outputs.length > 0) && (
              <div className="pt-2 space-y-1.5" style={{ borderTop: '1px solid var(--border)' }}>
                {typeDef.inputs.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap">
                    <span className="text-[9px] font-bold uppercase w-8" style={{ color: 'var(--text-3)' }}>IN</span>
                    {typeDef.inputs.map((p) => (
                      <span key={p} className="text-[9px] px-1.5 py-0.5 rounded font-mono"
                            style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border)', color: 'var(--text-2)' }}>
                        {p}
                      </span>
                    ))}
                  </div>
                )}
                {typeDef.outputs.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap">
                    <span className="text-[9px] font-bold uppercase w-8" style={{ color: 'var(--text-3)' }}>OUT</span>
                    {typeDef.outputs.map((p) => (
                      <span key={p} className="text-[9px] px-1.5 py-0.5 rounded font-mono"
                            style={{ background: 'var(--brand-light)', border: '1px solid var(--brand)', color: 'var(--brand)' }}>
                        {p}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* QUERY & API */}
        {tab === 'query' && (
          <div className="flex-1 min-h-0 overflow-hidden">
            <QueryApiPanel
              nodeId={node.id}
              nodeType={data.type}
              queryTemplate={typeDef?.queryTemplate}
              config={data.config ?? {}}
            />
          </div>
        )}

        {/* SCHEMA */}
        {tab === 'schema' && typeDef && (
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <SchemaTable fields={typeDef.inputSchema}  title="↓ Input fields"             accentColor="var(--text-3)" />
            <div style={{ borderTop: '1px solid var(--border)' }} />
            <SchemaTable fields={typeDef.outputSchema} title="↑ Output fields → next node" accentColor="var(--brand)" />
          </div>
        )}

        {/* DATA FLOW */}
        {tab === 'dataflow' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--text-3)' }}>
                ↓ Received from upstream
              </p>
              {inputs && Object.keys(inputs).length > 0 ? (
                <div className="space-y-2">
                  {Object.entries(inputs).map(([upstreamId, payload]) => (
                    <div key={upstreamId} className="rounded-lg p-2"
                         style={{ border: '1px solid var(--border)', background: 'var(--bg-sidebar)' }}>
                      <p className="text-[9px] font-mono mb-1" style={{ color: 'var(--text-3)' }}>{upstreamId}</p>
                      <pre className="text-[10px] font-mono overflow-auto whitespace-pre-wrap max-h-32 leading-relaxed"
                           style={{ color: 'var(--text-2)' }}>
                        {JSON.stringify(payload, null, 2)}
                      </pre>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg px-3 py-2.5 text-center"
                     style={{ border: '1px dashed var(--border-md)' }}>
                  <p className="text-[10px]" style={{ color: 'var(--text-3)' }}>
                    {status === 'idle' ? 'Run the workflow to see incoming data' : 'No upstream inputs for this node'}
                  </p>
                </div>
              )}
            </div>

            <div style={{ borderTop: '1px solid var(--border)' }} />

            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--brand)' }}>
                ↑ Produced by this node
              </p>
              {output ? (
                <div className="rounded-lg p-2"
                     style={{ border: '1px solid var(--brand)', background: 'var(--bg-sidebar)' }}>
                  <pre className="text-[10px] font-mono overflow-auto whitespace-pre-wrap max-h-48 leading-relaxed"
                       style={{ color: 'var(--text-2)' }}>
                    {JSON.stringify(output, null, 2)}
                  </pre>
                </div>
              ) : (
                <div className="rounded-lg px-3 py-2.5 text-center"
                     style={{ border: '1px dashed var(--border-md)' }}>
                  <p className="text-[10px]" style={{ color: 'var(--text-3)' }}>Output appears here after execution</p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* OUTPUT */}
        {tab === 'output' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {output ? (
              <>
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: '#10b981' }} />
                  <p className="text-[10px] font-semibold" style={{ color: '#10b981' }}>Last execution output</p>
                </div>
                <pre className="text-[10px] font-mono rounded-lg p-3 overflow-auto whitespace-pre-wrap max-h-96 leading-relaxed"
                     style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border)', color: 'var(--text-2)' }}>
                  {JSON.stringify(output, null, 2)}
                </pre>
              </>
            ) : (
              <>
                <div className="rounded-lg px-3 py-2.5 flex items-start gap-2"
                     style={{ border: '1px solid var(--border)', background: 'var(--bg-sidebar)' }}>
                  <span className="mt-0.5" style={{ color: 'var(--text-3)' }}>▶</span>
                  <div>
                    <p className="text-[11px] font-medium" style={{ color: 'var(--text-2)' }}>No output yet</p>
                    <p className="text-[10px] mt-0.5" style={{ color: 'var(--text-3)' }}>
                      Click <span className="font-semibold" style={{ color: 'var(--brand)' }}>Run Workflow</span> or use <span className="font-semibold" style={{ color: 'var(--brand)' }}>Test Node</span> in the Query & API tab.
                    </p>
                  </div>
                </div>
                {typeDef && typeDef.outputSchema.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--text-3)' }}>
                      Expected output shape
                    </p>
                    <pre className="text-[10px] font-mono rounded-lg p-3 overflow-auto whitespace-pre leading-relaxed"
                         style={{ background: 'var(--bg-sidebar)', border: '1px solid var(--border)', color: 'var(--text-2)' }}>
                      {renderSchemaPreview(typeDef.outputSchema)}
                    </pre>
                  </div>
                )}
              </>
            )}
          </div>
        )}

      </div>
    </aside>
  );
}
