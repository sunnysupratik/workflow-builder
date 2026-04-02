export type NodeCategory = 'trigger' | 'collector' | 'extractor' | 'analyser' | 'filter' | 'output' | 'utility';

export interface ConfigField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
  default: string | number;
}

export interface SchemaField {
  name: string;
  type: 'string' | 'number' | 'boolean' | 'object' | 'array' | 'datetime';
  description: string;
  required?: boolean;
}

export interface NodeTypeDef {
  type: string;
  label: string;
  category: NodeCategory;
  colour: string;
  description: string;
  inputs: string[];
  outputs: string[];
  config: ConfigField[];
  inputSchema: SchemaField[];
  outputSchema: SchemaField[];
  queryTemplate?: string;
}

export const CATEGORY_META: Record<NodeCategory, { label: string; colour: string; icon: string }> = {
  trigger:   { label: 'Triggers',   colour: '#f97316', icon: '⚡' },
  collector: { label: 'Collectors', colour: '#3b82f6', icon: '📥' },
  extractor: { label: 'Extractors', colour: '#8b5cf6', icon: '🔬' },
  analyser:  { label: 'Analysers',  colour: '#14b8a6', icon: '📊' },
  filter:    { label: 'Filters',    colour: '#f59e0b', icon: '🔀' },
  output:    { label: 'Outputs',    colour: '#64748b', icon: '📤' },
  utility:   { label: 'Utility',    colour: '#10b981', icon: '🌐' },
};

export const NODE_TYPE_DEFS: NodeTypeDef[] = [
  // TRIGGERS
  {
    type: 'trigger', label: 'Alert Trigger', category: 'trigger', colour: '#f97316',
    description: 'Entry point. Selects alert type and supplies alert metadata to all downstream nodes.',
    inputs: [], outputs: ['alert_context'],
    config: [
      { key: 'alert_type', label: 'Alert Type', type: 'select',
        options: ['fx_front_running', 'fi_spoofing', 'fi_wash_trading'], default: 'fx_front_running' },
      { key: 'alert_id',       label: 'Alert ID',       type: 'text',   default: 'FRO-001' },
      { key: 'trader_id',      label: 'Trader ID',      type: 'text',   default: 'TRADER_001' },
      { key: 'instrument',     label: 'Instrument',     type: 'text',   default: 'EUR/USD' },
      { key: 'tenor',          label: 'Tenor',          type: 'text',   default: '' },
      { key: 'window_minutes', label: 'Lookback (min)', type: 'number', default: 60 },
    ],
    inputSchema: [],
    outputSchema: [
      { name: 'alert_id',       type: 'string',  description: 'Unique alert identifier',                          required: true },
      { name: 'alert_type',     type: 'string',  description: 'fx_front_running | fi_spoofing | fi_wash_trading', required: true },
      { name: 'trader_id',      type: 'string',  description: 'Trader identifier',                               required: true },
      { name: 'instrument',     type: 'string',  description: 'e.g. EUR/USD, UST',                               required: true },
      { name: 'tenor',          type: 'string',  description: 'FI tenor (2yr / 5yr / 10yr / 30yr)' },
      { name: 'window_minutes', type: 'number',  description: 'Lookback window in minutes',                      required: true },
    ],
  },

  // COLLECTORS
  {
    type: 'order_collector', label: 'Order Collector', category: 'collector', colour: '#3b82f6',
    description: 'Fetches client & own orders for a trader within the time window from hs_client_order.',
    inputs: ['alert_context'], outputs: ['raw_orders'],
    config: [
      { key: 'table', label: 'Source Table', type: 'text',   default: 'hs_client_order' },
      { key: 'sort',  label: 'Sort',         type: 'select', options: ['ASC', 'DESC'], default: 'ASC' },
    ],
    queryTemplate:
`SELECT order_id, execution_type, order_date,
       order_quantity, order_fill_quantity,
       order_strategy_name, order_type,
       order_status, product_key, asset_class,
       action, book, currency_pair,
       trader_id, client_order_ref
FROM   {table}
WHERE  trader_id = '{trader_id}'
ORDER  BY order_date {sort}`,
    inputSchema: [
      { name: 'trader_id',      type: 'string', description: 'From Alert Trigger', required: true },
      { name: 'instrument',     type: 'string', description: 'From Alert Trigger' },
      { name: 'window_minutes', type: 'number', description: 'Lookback window' },
    ],
    outputSchema: [
      { name: 'rows',   type: 'number', description: 'Number of rows returned',          required: true },
      { name: 'status', type: 'string', description: 'OK | NO_DATA | ERROR | TIMEOUT',   required: true },
      { name: 'data[]', type: 'array',  description: 'Raw order rows (typed by extractor)' },
    ],
  },
  {
    type: 'book_collector', label: 'Book / Execution Collector', category: 'collector', colour: '#3b82f6',
    description: 'Fetches 24hr execution book records for a given book and currency pair from hs_execution.',
    inputs: ['alert_context'], outputs: ['raw_book'],
    config: [
      { key: 'table',        label: 'Source Table', type: 'text',   default: 'hs_execution' },
      { key: 'window_hours', label: 'Window (hrs)', type: 'number', default: 24 },
    ],
    queryTemplate:
`SELECT execution_id, query_date, book,
       product_key, trade_type,
       trade_version, quantity, price
FROM   {table}
WHERE  currency_pair = '{instrument}'
  AND  query_date >= CURRENT_TIMESTAMP
                   - INTERVAL '{window_hours} hours'`,
    inputSchema: [
      { name: 'instrument',    type: 'string', description: 'Currency pair / instrument', required: true },
      { name: 'window_minutes',type: 'number', description: 'Converted to hours internally' },
    ],
    outputSchema: [
      { name: 'rows',   type: 'number', description: 'Number of book records returned' },
      { name: 'status', type: 'string', description: 'OK | NO_DATA | ERROR | TIMEOUT' },
      { name: 'data[]', type: 'array',  description: 'Raw execution rows' },
    ],
  },
  {
    type: 'market_collector', label: 'Market Data Collector', category: 'collector', colour: '#3b82f6',
    description: 'Fetches market snapshots (bid/ask/mid/spread/yield) for the instrument and time window.',
    inputs: ['alert_context'], outputs: ['raw_market'],
    config: [
      { key: 'table', label: 'Source Table', type: 'text', default: 'market_snapshots' },
    ],
    queryTemplate:
`SELECT snapshot_id, timestamp, instrument,
       bid_size, ask_size, mid,
       bid_yield, ask_yield, spread_bps,
       bid_size_dv01, ask_size_dv01
FROM   {table}
WHERE  instrument = '{instrument}'
  AND  timestamp BETWEEN '{window_start}'
                     AND '{window_end}'
ORDER  BY timestamp ASC`,
    inputSchema: [
      { name: 'instrument',    type: 'string', description: 'e.g. EUR/USD', required: true },
      { name: 'window_minutes',type: 'number', description: 'Determines window_start / window_end' },
    ],
    outputSchema: [
      { name: 'rows',   type: 'number', description: 'Number of market snapshots' },
      { name: 'status', type: 'string', description: 'OK | NO_DATA | ERROR | TIMEOUT' },
      { name: 'data[]', type: 'array',  description: 'Snapshot rows with bid/ask/mid/yield' },
    ],
  },
  {
    type: 'comms_collector', label: 'Comms Collector', category: 'collector', colour: '#3b82f6',
    description: 'Fetches trader communications (chat, phone, email) for the alert window.',
    inputs: ['alert_context'], outputs: ['raw_comms'],
    config: [
      { key: 'table', label: 'Source Table', type: 'text', default: 'trader_communications' },
    ],
    queryTemplate:
`SELECT comm_id, trader_id, timestamp,
       channel, content_summary,
       flagged_keywords, counterparty
FROM   {table}
WHERE  trader_id = '{trader_id}'
  AND  timestamp BETWEEN '{window_start}'
                     AND '{window_end}'
ORDER  BY timestamp ASC`,
    inputSchema: [
      { name: 'trader_id',     type: 'string', description: 'From Alert Trigger', required: true },
      { name: 'window_minutes',type: 'number', description: 'Window around alert time' },
    ],
    outputSchema: [
      { name: 'rows',   type: 'number', description: 'Number of comms records' },
      { name: 'status', type: 'string', description: 'OK | NO_DATA | ERROR | TIMEOUT' },
      { name: 'data[]', type: 'array',  description: 'Comms rows with flagged_keywords field' },
    ],
  },
  {
    type: 'fi_auction_collector', label: 'Auction Calendar Collector', category: 'collector', colour: '#3b82f6',
    description: 'Checks auction_calendar for DMO/Treasury auctions within ±2hr of alert time.',
    inputs: ['alert_context'], outputs: ['raw_auction'],
    config: [
      { key: 'table',        label: 'Source Table', type: 'text',   default: 'auction_calendar' },
      { key: 'window_hours', label: 'Window (hrs)', type: 'number', default: 2 },
    ],
    queryTemplate:
`SELECT auction_id, issuer, instrument,
       tenor, auction_time, auction_type,
       expected_size_dv01
FROM   {table}
WHERE  instrument = '{instrument}'
  AND  tenor      = '{tenor}'
  AND  auction_time BETWEEN
         '{alert_time}' - INTERVAL '{window_hours} hours'
     AND '{alert_time}' + INTERVAL '{window_hours} hours'`,
    inputSchema: [
      { name: 'instrument', type: 'string', description: 'FI instrument e.g. UST', required: true },
      { name: 'tenor',      type: 'string', description: 'e.g. 10yr' },
    ],
    outputSchema: [
      { name: 'rows',            type: 'number',  description: 'Auction records found' },
      { name: 'auction_imminent',type: 'boolean', description: 'True if auction within window' },
      { name: 'status',          type: 'string',  description: 'OK | NO_DATA | ERROR | TIMEOUT' },
    ],
  },
  {
    type: 'counterparty_collector', label: 'Counterparty Collector', category: 'collector', colour: '#3b82f6',
    description: 'Fetches counterparty relationship data including affiliation and beneficial ownership flags.',
    inputs: ['alert_context'], outputs: ['raw_counterparty'],
    config: [
      { key: 'table', label: 'Source Table', type: 'text', default: 'counterparty_reference' },
    ],
    queryTemplate:
`SELECT counterparty_id, counterparty_name,
       is_affiliated, relationship_type,
       shared_beneficial_owner, jurisdiction
FROM   {table}
WHERE  counterparty_id IN (
  SELECT DISTINCT counterparty_id
  FROM   fi_executions
  WHERE  trader_id = '{trader_id}'
)`,
    inputSchema: [
      { name: 'trader_id', type: 'string', description: 'Used to look up execution counterparties', required: true },
    ],
    outputSchema: [
      { name: 'rows',   type: 'number', description: 'Counterparty records found' },
      { name: 'status', type: 'string', description: 'OK | NO_DATA | ERROR | TIMEOUT' },
      { name: 'data[]', type: 'array',  description: 'Rows with is_affiliated + shared_beneficial_owner' },
    ],
  },

  // EXTRACTORS
  {
    type: 'order_extractor', label: 'Order Extractor', category: 'extractor', colour: '#8b5cf6',
    description: 'Parses raw order rows → typed OrderRecord. Labels OWN (client_order_ref IS NULL) vs CLIENT.',
    inputs: ['raw_orders'], outputs: ['order_records'], config: [],
    queryTemplate:
`-- Validation + labelling (no DB call)
LABEL = 'OWN'    IF client_order_ref IS NULL
LABEL = 'CLIENT' IF client_order_ref IS NOT NULL
SKIP row if mandatory fields missing → log validation_error
CAST order_quantity, order_fill_quantity → float`,
    inputSchema: [
      { name: 'data[]', type: 'array', description: 'Raw rows from Order Collector', required: true },
    ],
    outputSchema: [
      { name: 'order_id',            type: 'string',   description: 'Unique order identifier',        required: true },
      { name: 'execution_type',      type: 'string',   description: 'new | trade | cancel | replace | filled' },
      { name: 'order_date',          type: 'datetime', description: 'Order event timestamp' },
      { name: 'order_quantity',      type: 'number',   description: 'Original order size' },
      { name: 'order_fill_quantity', type: 'number',   description: 'Filled qty (default 0)' },
      { name: 'order_strategy_name', type: 'string',   description: 'e.g. TWAP, VWAP, LIMIT' },
      { name: 'order_type',          type: 'string',   description: 'Order type' },
      { name: 'order_status',        type: 'string',   description: 'Current status' },
      { name: 'product_key',         type: 'string',   description: 'Instrument key' },
      { name: 'asset_class',         type: 'string',   description: 'FX | FI' },
      { name: 'book',                type: 'string',   description: 'Trading book' },
      { name: 'currency_pair',       type: 'string',   description: 'e.g. EUR/USD' },
      { name: 'trader_id',           type: 'string',   description: 'Trader identifier' },
      { name: 'label',               type: 'string',   description: 'OWN | CLIENT  (derived)' },
      { name: 'record_count',        type: 'number',   description: 'Total valid records' },
    ],
  },
  {
    type: 'book_extractor', label: 'Book Extractor', category: 'extractor', colour: '#8b5cf6',
    description: 'Parses raw execution rows → typed BookRecord.',
    inputs: ['raw_book'], outputs: ['book_records'], config: [],
    queryTemplate:
`-- Validation + typing (no DB call)
SKIP row if execution_id or query_date missing
CAST quantity → float, price → float`,
    inputSchema: [
      { name: 'data[]', type: 'array', description: 'Raw rows from Book Collector', required: true },
    ],
    outputSchema: [
      { name: 'execution_id',  type: 'string',   description: 'Unique execution ID',    required: true },
      { name: 'query_date',    type: 'datetime', description: 'Execution timestamp' },
      { name: 'book',          type: 'string',   description: 'Trading book' },
      { name: 'product_key',   type: 'string',   description: 'Instrument key' },
      { name: 'trade_type',    type: 'string',   description: 'PROP | CLIENT | HEDGE' },
      { name: 'trade_version', type: 'number',   description: 'Version number' },
      { name: 'quantity',      type: 'number',   description: 'Trade quantity' },
      { name: 'price',         type: 'number',   description: 'Execution price' },
      { name: 'record_count',  type: 'number',   description: 'Total valid records' },
    ],
  },
  {
    type: 'market_extractor', label: 'Market Extractor', category: 'extractor', colour: '#8b5cf6',
    description: 'Parses market snapshots → MarketSnapshot. Labels PRE / TRADER_ENTRY / CLIENT_EXEC / POST.',
    inputs: ['raw_market'], outputs: ['market_records'], config: [],
    queryTemplate:
`-- Labelling (no DB call)
IF timestamp < trader_entry_time  → PRE
IF timestamp = trader_entry_time  → TRADER_ENTRY
IF timestamp = client_exec_time   → CLIENT_EXEC
IF timestamp > client_exec_time   → POST`,
    inputSchema: [
      { name: 'data[]', type: 'array', description: 'Raw snapshot rows from Market Collector', required: true },
    ],
    outputSchema: [
      { name: 'snapshot_id',  type: 'string',   description: 'Unique snapshot ID', required: true },
      { name: 'timestamp',    type: 'datetime', description: 'Snapshot time' },
      { name: 'instrument',   type: 'string',   description: 'e.g. EUR/USD' },
      { name: 'bid_size',     type: 'number',   description: 'Bid depth' },
      { name: 'ask_size',     type: 'number',   description: 'Ask depth' },
      { name: 'mid',          type: 'number',   description: 'Mid price' },
      { name: 'spread_bps',   type: 'number',   description: 'Bid-ask spread in bps' },
      { name: 'bid_yield',    type: 'number',   description: 'Bid yield (FI only)' },
      { name: 'ask_yield',    type: 'number',   description: 'Ask yield (FI only)' },
      { name: 'label',        type: 'string',   description: 'PRE | TRADER_ENTRY | CLIENT_EXEC | POST | SPOOF_ACTIVE' },
      { name: 'record_count', type: 'number',   description: 'Total valid snapshots' },
    ],
  },
  {
    type: 'fi_order_extractor', label: 'FI Order Extractor', category: 'extractor', colour: '#8b5cf6',
    description: 'Parses FI order book rows → FIOrderRecord with DV01, yield, and event_type fields.',
    inputs: ['raw_orders'], outputs: ['fi_order_records'], config: [],
    queryTemplate:
`-- Validation + typing (no DB call)
CAST dv01 → float
DERIVE time_to_cancel_ms = CANCEL.ts - PLACE.ts
SKIP if order_id or event_type missing`,
    inputSchema: [
      { name: 'data[]', type: 'array', description: 'Raw FI order book rows', required: true },
    ],
    outputSchema: [
      { name: 'order_id',            type: 'string',   description: 'Order identifier',       required: true },
      { name: 'trader_id',           type: 'string',   description: 'Trader identifier' },
      { name: 'instrument',          type: 'string',   description: 'e.g. UST, Gilt' },
      { name: 'tenor',               type: 'string',   description: '2yr | 5yr | 10yr | 30yr' },
      { name: 'event_type',          type: 'string',   description: 'PLACE | CANCEL | FILL',  required: true },
      { name: 'direction',           type: 'string',   description: 'BUY | SELL' },
      { name: 'quantity_face_value', type: 'number',   description: 'Face value' },
      { name: 'dv01',                type: 'number',   description: 'DV01 of order' },
      { name: 'price',               type: 'number',   description: 'Order price' },
      { name: 'yield_rate',          type: 'number',   description: 'Order yield' },
      { name: 'side',                type: 'string',   description: 'BID | ASK' },
      { name: 'time_to_cancel_ms',   type: 'number',   description: 'ms from PLACE to CANCEL (derived)' },
      { name: 'on_the_run_flag',     type: 'boolean',  description: 'True if on-the-run benchmark' },
      { name: 'venue',               type: 'string',   description: 'Execution venue' },
    ],
  },
  {
    type: 'fi_execution_extractor', label: 'FI Execution Extractor', category: 'extractor', colour: '#8b5cf6',
    description: 'Parses FI execution records with cleared_via, counterparty, and DV01 fields.',
    inputs: ['raw_book'], outputs: ['fi_execution_records'], config: [],
    queryTemplate:
`-- Validation + typing (no DB call)
CAST dv01, yield_rate → float
VALIDATE cleared_via ∈ (CCP, BILATERAL)`,
    inputSchema: [
      { name: 'data[]', type: 'array', description: 'Raw FI execution rows', required: true },
    ],
    outputSchema: [
      { name: 'execution_id',        type: 'string',   description: 'Unique execution ID', required: true },
      { name: 'trader_id',           type: 'string',   description: 'Trader identifier' },
      { name: 'instrument',          type: 'string',   description: 'FI instrument' },
      { name: 'tenor',               type: 'string',   description: 'Tenor bucket' },
      { name: 'direction',           type: 'string',   description: 'BUY | SELL' },
      { name: 'quantity_face_value', type: 'number',   description: 'Face value' },
      { name: 'dv01',                type: 'number',   description: 'DV01 of position' },
      { name: 'price',               type: 'number',   description: 'Execution price' },
      { name: 'yield_rate',          type: 'number',   description: 'Execution yield' },
      { name: 'timestamp',           type: 'datetime', description: 'Execution time' },
      { name: 'counterparty',        type: 'string',   description: 'Counterparty name' },
      { name: 'cleared_via',         type: 'string',   description: 'CCP | BILATERAL' },
    ],
  },
  {
    type: 'wash_trade_extractor', label: 'Wash Trade Extractor', category: 'extractor', colour: '#8b5cf6',
    description: 'Enriches FI executions with affiliation flags joined from counterparty reference data.',
    inputs: ['raw_book', 'raw_counterparty'], outputs: ['wash_trade_records'], config: [],
    queryTemplate:
`-- JOIN + enrichment (no DB call)
JOIN fi_executions ON counterparty_reference
  USING counterparty_id
DERIVE is_affiliated       = ref.is_affiliated
DERIVE shared_beneficial_owner = ref.shared_beneficial_owner`,
    inputSchema: [
      { name: 'data[]',              type: 'array', description: 'FI execution rows',            required: true },
      { name: 'counterparty_data[]', type: 'array', description: 'Counterparty reference records' },
    ],
    outputSchema: [
      { name: 'execution_id',           type: 'string',   description: 'Execution ID',           required: true },
      { name: 'trader_id',              type: 'string',   description: 'Trader identifier' },
      { name: 'instrument',             type: 'string',   description: 'FI instrument' },
      { name: 'tenor',                  type: 'string',   description: 'Tenor bucket' },
      { name: 'direction',              type: 'string',   description: 'BUY | SELL' },
      { name: 'quantity_face_value',    type: 'number',   description: 'Face value' },
      { name: 'dv01',                   type: 'number',   description: 'DV01' },
      { name: 'price',                  type: 'number',   description: 'Execution price' },
      { name: 'yield_rate',             type: 'number',   description: 'Execution yield' },
      { name: 'timestamp',              type: 'datetime', description: 'Execution time' },
      { name: 'counterparty_id',        type: 'string',   description: 'Counterparty ID' },
      { name: 'counterparty_name',      type: 'string',   description: 'Counterparty name' },
      { name: 'is_affiliated',          type: 'boolean',  description: 'True if affiliated entity' },
      { name: 'shared_beneficial_owner',type: 'boolean',  description: 'True = STOP condition' },
      { name: 'cleared_via',            type: 'string',   description: 'CCP | BILATERAL' },
      { name: 'settlement_date',        type: 'datetime', description: 'Settlement date' },
    ],
  },

  // ANALYSERS
  {
    type: 'order_lifecycle_analyser', label: 'Order Lifecycle Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Computes initial_qty, total_filled, duration string, and fill status from order events.',
    inputs: ['order_records'], outputs: ['lifecycle_result'], config: [],
    queryTemplate:
`initial_qty  = order_quantity WHERE execution_type = 'new'
total_filled = SUM(order_fill_quantity)
               WHERE execution_type = 'trade'
duration     = MAX(order_date) - MIN(order_date)
             → "X days, X hrs, X min, X.XXX sec"

status:
  replace exists → "order was replaced"
  trade exists   → "filled for {total_filled}"
  filled = 0     → "no executions"
  partial        → "partially filled"
  complete       → "filled"`,
    inputSchema: [
      { name: 'order_records[]', type: 'array', description: 'Typed OrderRecord list', required: true },
    ],
    outputSchema: [
      { name: 'initial_qty',   type: 'number',   description: 'Size from NEW event',                  required: true },
      { name: 'total_filled',  type: 'number',   description: 'Sum of all fills' },
      { name: 'duration',      type: 'string',   description: '"X days, X hours, X minutes, X.XXX seconds"' },
      { name: 'status',        type: 'string',   description: 'filled | partially filled | no executions | order was replaced' },
      { name: 'start_time',    type: 'datetime', description: 'MIN(order_date)' },
      { name: 'end_time',      type: 'datetime', description: 'MAX(order_date)' },
      { name: 'strategy_name', type: 'string',   description: 'e.g. TWAP, VWAP' },
      { name: 'order_type',    type: 'string',   description: 'Order type' },
      { name: 'product_key',   type: 'string',   description: 'Instrument' },
      { name: 'currency_pair', type: 'string',   description: 'Currency pair' },
    ],
  },
  {
    type: 'trade_metrics_analyser', label: 'Trade Metrics Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Counts book trades in before/during/after windows. Needs start_time and end_time from Order Lifecycle.',
    inputs: ['book_records', 'lifecycle_result'], outputs: ['trade_metrics_result'],
    config: [
      { key: 'window_pre_minutes',  label: 'Pre-window (min)',  type: 'number', default: 30 },
      { key: 'window_post_minutes', label: 'Post-window (min)', type: 'number', default: 30 },
    ],
    queryTemplate:
`before_range: (fr_start - {window_pre_minutes}min) → order_start
during_range: order_start → fr_end
after_range:  fr_end → (fr_end + {window_post_minutes}min)

before_count = COUNT(*) WHERE ts IN before_range
during_count = COUNT(*) WHERE ts IN during_range
after_count  = COUNT(*) WHERE ts IN after_range`,
    inputSchema: [
      { name: 'book_records[]', type: 'array',    description: 'Typed BookRecord list',         required: true },
      { name: 'start_time',     type: 'datetime', description: 'From Order Lifecycle Analyser', required: true },
      { name: 'end_time',       type: 'datetime', description: 'From Order Lifecycle Analyser', required: true },
    ],
    outputSchema: [
      { name: 'before_count', type: 'number', description: 'Trades in pre-order window' },
      { name: 'during_count', type: 'number', description: 'Trades during order window' },
      { name: 'after_count',  type: 'number', description: 'Trades post-order window' },
      { name: 'before_range', type: 'string', description: 'ISO datetime range string' },
      { name: 'during_range', type: 'string', description: 'ISO datetime range string' },
      { name: 'after_range',  type: 'string', description: 'ISO datetime range string' },
    ],
  },
  {
    type: 'fi_otr_analyser', label: 'FI OTR by Tenor Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'DV01-normalised OTR per tenor bucket. FLAG threshold: overall OTR > 15.0 (after auction adjustment).',
    inputs: ['fi_order_records'], outputs: ['otr_result'], config: [],
    queryTemplate:
`FOR EACH tenor IN (2yr, 5yr, 10yr, 30yr):
  cancel_dv01 = SUM(dv01) WHERE event_type='CANCEL'
  fill_dv01   = MAX(SUM(dv01 WHERE event_type='FILL'), 1)
  otr[tenor]  = cancel_dv01 / fill_dv01

overall = SUM(all cancel dv01) / MAX(SUM(all fill dv01), 1)
FLAG if overall > 15.0 (× otr_adjustment_factor from Auction)`,
    inputSchema: [
      { name: 'fi_order_records[]', type: 'array', description: 'FIOrderRecord list', required: true },
    ],
    outputSchema: [
      { name: 'otr_per_tenor',              type: 'object', description: '{ "2yr": float, "5yr": float, ... }' },
      { name: 'overall_otr_dv01_normalised', type: 'number', description: 'Overall DV01-weighted OTR → FLAG if > 15.0' },
    ],
  },
  {
    type: 'fi_cancel_latency_analyser', label: 'Cancel Latency Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Median cancel latency in ms. FLAG threshold: < 40ms.',
    inputs: ['fi_order_records'], outputs: ['latency_result'], config: [],
    queryTemplate:
`FOR EACH order:
  IF CANCEL record exists:
    latency = CANCEL.timestamp - PLACE.timestamp (ms)

latency_ms  = MEDIAN(all latency values)
sample_size = COUNT(CANCEL records)
FLAG if latency_ms < 40`,
    inputSchema: [
      { name: 'fi_order_records[]', type: 'array', description: 'FIOrderRecord list with time_to_cancel_ms', required: true },
    ],
    outputSchema: [
      { name: 'latency_ms',  type: 'number', description: 'Median cancel latency → FLAG if < 40ms' },
      { name: 'sample_size', type: 'number', description: 'Number of CANCEL records used' },
    ],
  },
  {
    type: 'fi_yield_displacement_analyser', label: 'Yield Displacement Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Yield displacement bps between PRE baseline and SPOOF_ACTIVE peak. FLAG threshold: > 3.0 bps.',
    inputs: ['market_records'], outputs: ['yield_result'], config: [],
    queryTemplate:
`pre_yield   = AVG(mid_yield) WHERE label = 'PRE'
peak_yield  = MIN(mid_yield) WHERE label = 'SPOOF_ACTIVE'  -- BID side
            = MAX(mid_yield) WHERE label = 'SPOOF_ACTIVE'  -- ASK side
displacement_bps = ABS(pre_yield - peak_yield) * 100
FLAG if displacement_bps > 3.0`,
    inputSchema: [
      { name: 'market_records[]', type: 'array', description: 'MarketSnapshot list with mid_yield', required: true },
    ],
    outputSchema: [
      { name: 'pre_yield',        type: 'number', description: 'Avg mid yield in PRE window' },
      { name: 'peak_yield',       type: 'number', description: 'Peak yield during SPOOF_ACTIVE' },
      { name: 'displacement_bps', type: 'number', description: 'ABS move in bps → FLAG if > 3.0' },
      { name: 'direction',        type: 'string', description: 'BID | ASK (spoofing side)' },
    ],
  },
  {
    type: 'fi_book_imbalance_analyser', label: 'Book Imbalance Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'DV01-normalised bid/ask book imbalance ratio. FLAG threshold: > 4.0.',
    inputs: ['market_records'], outputs: ['imbalance_result'], config: [],
    queryTemplate:
`imbalance    = AVG(bid_size_dv01) / AVG(ask_size_dv01)
dominant_side = BID if imbalance > 1.0 else ASK
FLAG if imbalance > 4.0`,
    inputSchema: [
      { name: 'market_records[]', type: 'array', description: 'MarketSnapshot list with bid/ask_size_dv01', required: true },
    ],
    outputSchema: [
      { name: 'imbalance',     type: 'number', description: 'DV01 bid/ask ratio → FLAG if > 4.0' },
      { name: 'dominant_side', type: 'string', description: 'BID | ASK' },
    ],
  },
  {
    type: 'fi_directional_reversal_analyser', label: 'Directional Reversal Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Detects reversal in dominant trade direction between first 50% and last 50% of executions.',
    inputs: ['fi_execution_records'], outputs: ['reversal_result'], config: [],
    queryTemplate:
`early = executions WHERE ts <= PERCENTILE(ts, 50)
late  = executions WHERE ts >  PERCENTILE(ts, 50)
early_dominant = MODE(direction) FROM early
late_dominant  = MODE(direction) FROM late
reversal = (early_dominant != late_dominant)
FLAG if reversal = TRUE`,
    inputSchema: [
      { name: 'fi_execution_records[]', type: 'array', description: 'FIExecutionRecord list', required: true },
    ],
    outputSchema: [
      { name: 'reversal',       type: 'boolean', description: 'True if direction flipped → FLAG' },
      { name: 'early_dominant', type: 'string',  description: 'BUY | SELL in first 50%' },
      { name: 'late_dominant',  type: 'string',  description: 'BUY | SELL in last 50%' },
    ],
  },
  {
    type: 'fi_auction_analyser', label: 'Auction Calendar Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Proximity to DMO auction → OTR adjustment factor. Auction window REDUCES spoofing concern.',
    inputs: ['raw_auction'], outputs: ['auction_result'], config: [],
    queryTemplate:
`IF auction records found:
  minutes_to_auction   = |alert_time - auction_time| in min
  auction_imminent     = TRUE
  otr_adjustment_factor =
    1 + (60 - minutes_to_auction) / 60
    -- closer to auction → higher multiplier
ELSE:
  auction_imminent      = FALSE
  otr_adjustment_factor = 1.0`,
    inputSchema: [
      { name: 'raw_auction[]', type: 'array', description: 'Raw auction calendar rows', required: true },
    ],
    outputSchema: [
      { name: 'auction_imminent',      type: 'boolean', description: 'True if auction within 2hr window' },
      { name: 'issuer',                type: 'string',  description: 'DMO | Treasury | ECB' },
      { name: 'minutes_to_auction',    type: 'number',  description: 'Minutes to nearest auction (null if none)' },
      { name: 'otr_adjustment_factor', type: 'number',  description: 'Multiplier for OTR threshold (≥ 1.0)' },
    ],
  },
  {
    type: 'wash_pair_detector', label: 'Wash Pair Detector', category: 'analyser', colour: '#14b8a6',
    description: 'Finds offsetting BUY/SELL pairs within time window with same or affiliated counterparty.',
    inputs: ['wash_trade_records'], outputs: ['wash_pairs_result'],
    config: [
      { key: 'time_window_minutes', label: 'Pair window (min)', type: 'number', default: 5 },
    ],
    queryTemplate:
`FOR EACH buy, sell WHERE instrument matches:
  IF |buy.ts - sell.ts| < {time_window_minutes} min
  AND (buy.cpty_id = sell.cpty_id OR is_affiliated):
    quantity_match = ABS(buy_qty-sell_qty)/MAX(qty)
    price_match    = ABS(buy_px-sell_px)/buy_px*10000
    time_delta_min = sell_ts - buy_ts (minutes)
    → append pair to pairs[]`,
    inputSchema: [
      { name: 'wash_trade_records[]', type: 'array', description: 'Enriched WashTradeRecord list', required: true },
    ],
    outputSchema: [
      { name: 'pairs[]',            type: 'array',  description: 'Detected wash trading pairs' },
      { name: 'pair_count',         type: 'number', description: 'Total pairs → FLAG if > 0' },
      { name: 'avg_quantity_match', type: 'number', description: '0–1 similarity → FLAG if < 0.02' },
      { name: 'avg_price_match',    type: 'number', description: 'bps difference → FLAG if < 5 bps' },
      { name: 'avg_time_delta',     type: 'number', description: 'Avg mins between legs → FLAG if < 5' },
    ],
  },
  {
    type: 'volume_inflation_analyser', label: 'Volume Inflation Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Wash volume as % of total market volume. FLAG threshold: > 10%.',
    inputs: ['wash_pairs_result', 'wash_trade_records'], outputs: ['volume_result'], config: [],
    queryTemplate:
`total_wash_volume = SUM(qty_face_value) FROM pairs
total_mkt_volume  = SUM(qty_face_value) FROM all_trades
wash_volume_pct   = total_wash / total_mkt * 100
FLAG if wash_volume_pct > 10`,
    inputSchema: [
      { name: 'pairs[]',              type: 'array', description: 'Wash pairs',               required: true },
      { name: 'wash_trade_records[]', type: 'array', description: 'All trades for denominator',required: true },
    ],
    outputSchema: [
      { name: 'total_wash_volume', type: 'number', description: 'Face value of wash pairs' },
      { name: 'wash_volume_pct',   type: 'number', description: '% of total volume → FLAG if > 10%' },
    ],
  },
  {
    type: 'price_marking_analyser', label: 'Price Marking Analyser', category: 'analyser', colour: '#14b8a6',
    description: 'Checks if wash trades cluster near EOD (17:00 UTC) or SOFR/SONIA fixing window.',
    inputs: ['wash_pairs_result'], outputs: ['marking_result'], config: [],
    queryTemplate:
`FOR EACH pair IN pairs[]:
  near_eod    = buy_ts OR sell_ts WITHIN 30min of 17:00 UTC
  near_fixing = buy_ts OR sell_ts WITHIN 30min of SOFR/SONIA
FLAG if near_eod OR near_fixing`,
    inputSchema: [
      { name: 'pairs[]', type: 'array', description: 'Wash pairs from Wash Pair Detector', required: true },
    ],
    outputSchema: [
      { name: 'near_eod',       type: 'boolean', description: 'Any pair within 30min of 17:00 UTC' },
      { name: 'near_fixing',    type: 'boolean', description: 'Any pair within 30min of SOFR/SONIA fix' },
      { name: 'marking_concern',type: 'boolean', description: 'True if near_eod OR near_fixing → FLAG' },
    ],
  },

  // FILTERS
  {
    type: 'indicator_filter', label: 'Indicator Filter', category: 'filter', colour: '#f59e0b',
    description: 'Applies SOP thresholds to all analyser outputs and counts flagged indicators.',
    inputs: ['lifecycle_result','trade_metrics_result','otr_result','latency_result',
             'yield_result','imbalance_result','reversal_result','auction_result',
             'wash_pairs_result','volume_result','marking_result'],
    outputs: ['indicator_set'], config: [],
    queryTemplate:
`-- FX Front-Running flags (thresholds from YAML playbook)
direction_match        FLAG if own_dir = client_dir
fr_window_seconds      FLAG if (client_fill - own_fill).sec > 45
otr                    FLAG if COUNT(cancel)/MAX(COUNT(fill),1) > 8.0
cancel_latency_ms      FLAG if MEDIAN(latency_ms) < 50
fr_book_identified     FLAG if book position matches client_dir
fresh_position         FLAG if position_at_start = 0
exemption_scope        FLAG if exemption = NONE
active_investigation   FLAG if trader flag = TRUE  ← STOP
price_favoured_trader  FLAG if market moved for trader
price_move_bps         FLAG if ABS(move) > 2.0 AND favoured
pnl_bps                FLAG if exit_mid vs entry_mid > 1.0`,
    inputSchema: [
      { name: 'lifecycle_result',    type: 'object', description: 'From Order Lifecycle Analyser' },
      { name: 'trade_metrics_result',type: 'object', description: 'From Trade Metrics Analyser' },
      { name: 'otr_result',          type: 'object', description: 'From FI OTR Analyser' },
      { name: 'latency_result',      type: 'object', description: 'From Cancel Latency Analyser' },
      { name: 'yield_result',        type: 'object', description: 'From Yield Displacement Analyser' },
      { name: 'imbalance_result',    type: 'object', description: 'From Book Imbalance Analyser' },
      { name: 'reversal_result',     type: 'object', description: 'From Directional Reversal Analyser' },
      { name: 'auction_result',      type: 'object', description: 'From Auction Analyser' },
      { name: 'wash_pairs_result',   type: 'object', description: 'From Wash Pair Detector' },
      { name: 'volume_result',       type: 'object', description: 'From Volume Inflation Analyser' },
      { name: 'marking_result',      type: 'object', description: 'From Price Marking Analyser' },
    ],
    outputSchema: [
      { name: 'flag_count',  type: 'number', description: 'Total flagged indicators',             required: true },
      { name: 'flags',       type: 'object', description: '{ indicator_name: bool } all indicators' },
      { name: 'indicators[]',type: 'array',  description: '{ name, value, flagged, threshold_used }[]' },
    ],
  },
  {
    type: 'routing_engine', label: 'Routing Engine', category: 'filter', colour: '#f59e0b',
    description: 'Applies SOP routing rules → CLOSE / HUMAN REVIEW / ESCALATE.',
    inputs: ['indicator_set'], outputs: ['disposition'],
    config: [
      { key: 'escalate_threshold',     label: 'Escalate if flags ≥',     type: 'number', default: 5 },
      { key: 'human_review_threshold', label: 'Human review if flags ≥', type: 'number', default: 3 },
    ],
    queryTemplate:
`IF active_investigation = FLAGGED
  → HUMAN REVIEW (mandatory)
IF near_benchmark_fixing = FLAGGED [FI Spoof]
  → HUMAN REVIEW (mandatory)
IF shared_beneficial_owner = FLAGGED [FI Wash]
  → HUMAN REVIEW (mandatory)

IF flag_count >= {escalate_threshold}
  → ESCALATE
IF flag_count >= {human_review_threshold}
  → HUMAN REVIEW
ELSE
  → CLOSE`,
    inputSchema: [
      { name: 'flag_count', type: 'number', description: 'From Indicator Filter', required: true },
      { name: 'flags',      type: 'object', description: 'All indicator values',  required: true },
    ],
    outputSchema: [
      { name: 'disposition', type: 'string', description: 'CLOSE | HUMAN REVIEW | ESCALATE', required: true },
      { name: 'flag_count',  type: 'number', description: 'Passed through for audit' },
    ],
  },

  // OUTPUTS
  {
    type: 'summary_builder', label: 'Summary Builder', category: 'output', colour: '#64748b',
    description: 'Fills SOP summary templates. No free text — every sentence maps to a field.',
    inputs: ['lifecycle_result','trade_metrics_result','disposition'], outputs: ['summary_text'], config: [],
    queryTemplate:
`order_lifecycle_sentence =
  "A {order_type} order for {initial_qty} {product_key}
   was placed using {strategy_name} strategy in
   {currency_pair} which lasted for {duration} with {status}."

trade_metrics_sentence =
  "{during_count} trades were observed in {currency_pair}
   on the {book} book during the focus order submission."`,
    inputSchema: [
      { name: 'initial_qty',   type: 'number', description: 'From Order Lifecycle', required: true },
      { name: 'duration',      type: 'string', description: 'Duration string',      required: true },
      { name: 'status',        type: 'string', description: 'Order fill status' },
      { name: 'strategy_name', type: 'string', description: 'e.g. TWAP, VWAP' },
      { name: 'during_count',  type: 'number', description: 'From Trade Metrics' },
      { name: 'disposition',   type: 'string', description: 'From Routing Engine' },
    ],
    outputSchema: [
      { name: 'order_lifecycle_sentence', type: 'string', description: 'Rendered lifecycle sentence' },
      { name: 'trade_metrics_sentence',   type: 'string', description: 'Rendered trade metrics sentence' },
      { name: 'closing_note',             type: 'string', description: 'Full closing note paragraph' },
    ],
  },
  {
    type: 'ai_summary', label: 'AI Summary (Gemini)', category: 'output', colour: '#64748b',
    description: 'POST to Gemini gemini-2.5-flash → 3-section memo: FINDINGS, WHAT WAS RULED OUT, DEFENSIBILITY FLAG.',
    inputs: ['indicator_set','disposition'], outputs: ['ai_memo'],
    config: [
      { key: 'model',     label: 'Model',     type: 'text',   default: 'gemini-2.5-flash' },
      { key: 'max_words', label: 'Max words', type: 'number', default: 300 },
    ],
    queryTemplate:
`POST https://generativelanguage.googleapis.com/v1beta
     /models/{model}:generateContent?key=***

Body:
{
  "contents": [{ "parts": [{ "text":
    "You are a senior surveillance analyst.
     Alert type: {alert_type}
     Disposition: {disposition}
     Flags: {flags_json}

     Write (max {max_words} words):
     1. FINDINGS
     2. WHAT WAS RULED OUT
     3. DEFENSIBILITY FLAG: DEFENSIBLE |
        WEAKLY_DEFENSIBLE | NOT_DEFENSIBLE"
  }]}],
  "generationConfig": { "maxOutputTokens": 1024 }
}`,
    inputSchema: [
      { name: 'flag_count',  type: 'number', description: 'Total flagged indicators',  required: true },
      { name: 'flags',       type: 'object', description: 'All indicator flag values', required: true },
      { name: 'disposition', type: 'string', description: 'Routing outcome',           required: true },
      { name: 'alert_type',  type: 'string', description: 'Alert type from trigger' },
    ],
    outputSchema: [
      { name: 'memo',          type: 'string', description: 'Full 3-section memo text' },
      { name: 'defensibility', type: 'string', description: 'DEFENSIBLE | WEAKLY_DEFENSIBLE | NOT_DEFENSIBLE' },
    ],
  },
  {
    type: 'excel_builder', label: 'Excel Builder', category: 'output', colour: '#64748b',
    description: 'Generates colour-coded .xlsx with Orders, Book and Summary tabs. Column order and highlights per SOP.',
    inputs: ['order_records','book_records','summary_text','indicator_set','disposition'], outputs: ['excel_path'],
    config: [
      { key: 'output_dir', label: 'Output dir', type: 'text', default: 'results' },
    ],
    queryTemplate:
`Tab 1 — ORDERS
  Cols: order_id, version, order_strategy_name,
        order_type, order_side, order_status, ...
  Highlight: alert row = YELLOW (FFFF00)

Tab 2 — BOOK
  Highlight: before = BLUE  (ADD8E6)
             during = YELLOW(FFFF00)
             after  = GREEN (00FF00)

Tab 3 — SUMMARY
  Alert metadata + indicator flags table + closing note`,
    inputSchema: [
      { name: 'order_records[]', type: 'array',  description: 'Typed order records',    required: true },
      { name: 'book_records[]',  type: 'array',  description: 'Typed book records' },
      { name: 'summary_text',    type: 'object', description: 'Rendered summary text' },
      { name: 'indicator_set',   type: 'object', description: 'All indicator values' },
      { name: 'disposition',     type: 'string', description: 'Final routing outcome' },
    ],
    outputSchema: [
      { name: 'excel_url',  type: 'string', description: '/files/{filename} (proxied)',           required: true },
      { name: 'filename',   type: 'string', description: '{alert_id}_{alert_type}_report.xlsx' },
      { name: 'excel_path', type: 'string', description: 'Absolute server path' },
    ],
  },
  {
    type: 'audit_record', label: 'Audit Record', category: 'output', colour: '#64748b',
    description: 'Writes full JSON audit trail with thresholds snapshot, all indicator values, AI memo. Retention: 7yr.',
    inputs: ['indicator_set','disposition','ai_memo'], outputs: ['audit_path'],
    config: [
      { key: 'retention_years', label: 'Retention (yrs)', type: 'number', default: 7 },
    ],
    queryTemplate:
`{alert_id}_audit.json:
{
  "alert_id": ...,  "alert_type": ...,
  "playbook_version": "1.0",
  "effective_date": ...,
  "thresholds_snapshot": { ... },
  "analyser_results":   { ... },
  "indicators": [
    { "name":..., "value":...,
      "flagged":bool, "threshold_used":... }
  ],
  "disposition": ...,   "flag_count": ...,
  "ai_summary": ...,
  "processing_timestamp": ...,
  "excel_path": ...
}`,
    inputSchema: [
      { name: 'indicator_set', type: 'object', description: 'All indicators + values', required: true },
      { name: 'disposition',   type: 'string', description: 'Final routing outcome',   required: true },
      { name: 'ai_memo',       type: 'object', description: 'AI memo + defensibility' },
    ],
    outputSchema: [
      { name: 'audit_path', type: 'string', description: 'Path to {alert_id}_audit.json', required: true },
    ],
  },

  // UTILITY
  {
    type: 'http_request', label: 'HTTP Request', category: 'utility', colour: '#10b981',
    description: 'Makes a real HTTP call to any URL. Use as a data source or enrichment step. Params can reference upstream values via {placeholder} syntax.',
    inputs: ['context'], outputs: ['response_data'],
    config: [
      { key: 'endpoint', label: 'Endpoint URL', type: 'text',   default: 'http://localhost:8001/api/data/orders' },
      { key: 'method',   label: 'Method',       type: 'select', options: ['GET', 'POST', 'PUT'], default: 'GET' },
      { key: 'params',   label: 'Params (JSON)', type: 'text',  default: '{"trader_id": "", "limit": "50"}' },
      { key: 'headers',  label: 'Headers (JSON)', type: 'text', default: '' },
      { key: 'body',     label: 'Body (JSON)',   type: 'text',   default: '' },
    ],
    queryTemplate: `-- HTTP {method} {endpoint}
-- Params: {params}
-- Response rows will flow to downstream nodes`,
    inputSchema: [
      { name: 'context', type: 'object', description: 'Any upstream context (trader_id, instrument, etc.)' },
    ],
    outputSchema: [
      { name: 'status',      type: 'string', description: 'OK | ERROR',               required: true },
      { name: 'http_code',   type: 'number', description: 'HTTP response status code', required: true },
      { name: 'rows',        type: 'number', description: 'Number of rows returned' },
      { name: 'duration_ms', type: 'number', description: 'Round-trip time in ms' },
      { name: 'data[]',      type: 'array',  description: 'Response rows (first 20)' },
    ],
  },
];
