import { useCallback, useEffect, useRef } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
  useReactFlow,
} from '@xyflow/react';
import { SurveillanceNode } from './nodes/SurveillanceNode';
import { useWorkflowStore } from '../store/workflowStore';

const NODE_TYPES = { surveillanceNode: SurveillanceNode };

let _idCounter = 100;
const newId = () => `node_${++_idCounter}`;

export function WorkflowCanvas() {
  const {
    nodes, edges,
    onNodesChange, onEdgesChange, onConnect,
    selectNode, setNodes, nodeCatalog,
  } = useWorkflowStore();
  const { screenToFlowPosition, fitView } = useReactFlow();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const prevNodeCount = useRef(0);

  // Auto-fit when nodes are loaded onto an empty canvas (template load)
  useEffect(() => {
    if (prevNodeCount.current === 0 && nodes.length > 0) {
      setTimeout(() => fitView({ padding: 0.15, duration: 300 }), 50);
    }
    prevNodeCount.current = nodes.length;
  }, [nodes.length, fitView]);

  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/surveillance-node');
    if (!type) return;

    const def = nodeCatalog.find((d) => d.type === type);
    if (!def) return;

    const position = screenToFlowPosition({ x: e.clientX, y: e.clientY });
    const id = newId();

    const defaultConfig: Record<string, unknown> = {};
    def.config.forEach((f) => { defaultConfig[f.key] = f.default; });

    const newNode = {
      id,
      type: 'surveillanceNode',
      position,
      data: {
        type: def.type,
        label: def.label,
        category: def.category,
        colour: def.colour,
        config: defaultConfig,
      },
    };

    setNodes([...nodes, newNode]);
    selectNode(id);
  }, [nodes, screenToFlowPosition, selectNode, setNodes]);

  const onDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
  }, []);

  return (
    <div ref={wrapperRef} className="w-full h-full relative">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeClick={(_, node) => selectNode(node.id)}
        onPaneClick={() => selectNode(null)}
        onDrop={onDrop}
        onDragOver={onDragOver}
        nodeTypes={NODE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.15 }}
        minZoom={0.2}
        maxZoom={2}
        deleteKeyCode="Backspace"
        style={{ background: 'var(--bg-canvas)' }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.2}
          color="currentColor"
        />
        <Controls position="bottom-right" />
        <MiniMap
          position="bottom-left"
          nodeColor={(n) => { const d = n.data as { colour?: string }; return d.colour ?? '#94a3b8'; }}
        />
      </ReactFlow>

      {/* Drop hint */}
      {nodes.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center">
            <div className="text-5xl mb-4 opacity-20">⬡</div>
            <p className="text-sm font-semibold" style={{ color: 'var(--text-3)' }}>Canvas is empty</p>
            <p className="text-xs mt-1" style={{ color: 'var(--text-3)' }}>
              Load a template or drag nodes from the library
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
