import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Crown, Maximize2, Search, User, ZoomIn, ZoomOut } from 'lucide-react';
import './NetworkTreeView.css';

function TreeNode({ node, query, collapsedMap, onToggleCollapse, onSelectNode }) {
  const isExpanded = !collapsedMap[node.username];
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const q = query.trim().toLowerCase();
  const isMatched =
    q.length > 0 &&
    (node.username.toLowerCase().includes(q) ||
      String(node.referralCode || '').toLowerCase().includes(q));
  const isDimmed = q.length > 0 && !isMatched;

  const handleClick = () => {
    onSelectNode(node);
    if (hasChildren) {
      onToggleCollapse(node.username);
    }
  };

  return (
    <div className="vx-tree-branch">
      <button
        type="button"
        className={`vx-tree-node-btn ${isMatched ? 'is-matched' : ''} ${
          isDimmed ? 'is-dimmed' : ''
        }`}
        onClick={handleClick}
        title={`${node.username} (${node.referralCode})`}
      >
        <span className={`vx-node-box lvl-${node.level}`}>
          {node.level === 0 ? <Crown size={24} /> : <User size={20} />}
        </span>
        {hasChildren && <span className="vx-node-count-pill">{node.children.length}</span>}
        <span
          className="vx-node-username"
          style={node.level === 0 ? { color: 'var(--vx-gold)' } : undefined}
        >
          {node.username}
        </span>
        <span className="vx-node-code">{node.referralCode}</span>
      </button>

      {hasChildren && isExpanded && (
        <>
          <div className="vx-tree-vline" />
          <div className="vx-tree-children">
            {node.children.map((child) => (
              <div key={child.username} className="vx-tree-child-wrap">
                <TreeNode
                  node={child}
                  query={query}
                  collapsedMap={collapsedMap}
                  onToggleCollapse={onToggleCollapse}
                  onSelectNode={onSelectNode}
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default function NetworkTreeView() {
  const currentUser = useMemo(() => {
    try {
      const raw = localStorage.getItem('vaultx_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  const username = currentUser?.username || 'user';

  const [tree, setTree] = useState(null);
  const [zoom, setZoom] = useState(100);
  const [query, setQuery] = useState('');
  const [collapsedMap, setCollapsedMap] = useState({});
  const [selectedNode, setSelectedNode] = useState(null);

  const loadTree = useCallback(async () => {
    try {
      const res = await fetch(`/api/referrals/tree?username=${encodeURIComponent(username)}`);
      if (res.ok) {
        const data = await res.json();
        setTree(data.tree);
        setSelectedNode(data.tree);
      }
    } catch (err) {
      console.error('Failed to load network tree:', err);
    }
  }, [username]);

  useEffect(() => {
    loadTree();
  }, [loadTree]);

  const toggleCollapse = (uname) => {
    setCollapsedMap((prev) => ({ ...prev, [uname]: !prev[uname] }));
  };

  return (
    <div className="vx-tree-page">
      {/* Header + Zoom Controls */}
      <section className="vx-tree-hero">
        <div>
          <h1>
            <span style={{ color: 'var(--vx-gold)' }}>Network</span> Tree
          </h1>
          <p>Visualize your organization genealogy across Levels 1–4.</p>
        </div>

        <div className="vx-zoom-bar">
          <button
            type="button"
            className="vx-icon-action"
            style={{ width: 30, height: 30 }}
            onClick={() => setZoom((z) => Math.max(60, z - 10))}
            aria-label="Zoom out"
          >
            <ZoomOut size={15} />
          </button>
          <span className="vx-zoom-val">{zoom}%</span>
          <button
            type="button"
            className="vx-icon-action"
            style={{ width: 30, height: 30 }}
            onClick={() => setZoom((z) => Math.min(150, z + 10))}
            aria-label="Zoom in"
          >
            <ZoomIn size={15} />
          </button>
          <button
            type="button"
            className="vx-icon-action"
            style={{ width: 30, height: 30 }}
            onClick={() => {
              setZoom(100);
              setCollapsedMap({});
            }}
            title="Reset Zoom & Expand All"
            aria-label="Reset view"
          >
            <Maximize2 size={14} />
          </button>
        </div>
      </section>

      {/* Search Bar */}
      <div className="vx-input-wrap">
        <span className="vx-input-icon">
          <Search size={15} />
        </span>
        <input
          type="text"
          className="vx-input"
          placeholder="Search members by username or VX referral code..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {/* Genealogy Blueprint Canvas */}
      <section className="vx-tree-canvas" aria-label="Organization Genealogy Canvas">
        {tree ? (
          <div className="vx-tree-stage" style={{ transform: `scale(${zoom / 100})` }}>
            <TreeNode
              node={tree}
              query={query}
              collapsedMap={collapsedMap}
              onToggleCollapse={toggleCollapse}
              onSelectNode={setSelectedNode}
            />
          </div>
        ) : (
          <div style={{ color: 'var(--vx-text-muted)', fontSize: '0.84rem', margin: 'auto' }}>
            Loading organization tree...
          </div>
        )}
      </section>

      {/* Legend + Selected Node Inspector */}
      <div className="vx-tree-footer">
        <div className="vx-tree-legend">
          <span className="vx-legend-item">
            <span className="vx-org-dot" style={{ background: '#E2C185' }} /> You
          </span>
          <span className="vx-legend-item">
            <span className="vx-org-dot" style={{ background: '#38BDF8' }} /> Level 1
          </span>
          <span className="vx-legend-item">
            <span className="vx-org-dot" style={{ background: '#C084FC' }} /> Level 2
          </span>
          <span className="vx-legend-item">
            <span className="vx-org-dot" style={{ background: '#34D399' }} /> Level 3
          </span>
          <span className="vx-legend-item">
            <span className="vx-org-dot" style={{ background: '#FBBF24' }} /> Level 4
          </span>
        </div>

        {selectedNode && (
          <div className="vx-inspector-pill">
            <strong style={{ color: 'var(--vx-gold)' }}>@{selectedNode.username}</strong>
            <span style={{ color: 'var(--vx-text-muted)' }}>{selectedNode.referralCode}</span>
            <span>
              {selectedNode.level === 0 ? 'Root' : `Level ${selectedNode.level}`}
            </span>
            <span
              className="vx-feed-badge"
              style={
                selectedNode.isActivated
                  ? undefined
                  : { background: 'rgba(226, 193, 133, 0.14)', color: 'var(--vx-gold)' }
              }
            >
              {selectedNode.isActivated ? 'Active Package' : 'Free Member'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

