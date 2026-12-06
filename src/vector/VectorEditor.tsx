import React, { useMemo, useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceBetween,
  Blend,
  BringToFront,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  Combine,
  Component as ComponentIcon,
  Group as GroupIcon,
  LayoutGrid,
  PanelLeft,
  PanelLeftClose,
  Shapes,
  SquareMinus,
  Ungroup,
  Unlink,
  ClipboardPaste,
  Code2,
  Copy,
  CopyPlus,
  Download,
  Expand,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Lock,
  MessageSquare,
  Scissors,
  SendToBack,
  SquareDashedMousePointer,
  Trash2,
} from 'lucide-react';
import { cn } from '@grove/ui';
import { SidebarSearchInput } from '../ui/SidebarSearchInput';
import type { Action } from './actions';
import { EditorProvider, useEditor, type EditorContextValue } from './EditorContext';
import { useEditorState } from './useEditorState';
import { useEditorPersistence } from './useEditorPersistence';
import { useEditorChat } from './useEditorChat';
import { useEditorActions } from './useEditorActions';
import type { VectorFile } from './persistence';
import { useCanvasInteraction } from './useCanvasInteraction';
import { useCodeSync } from './useCodeSync';
import { useEditorShortcuts } from './useEditorShortcuts';
import { useCommandPalette } from './useCommandPalette';
import { CommandPalette } from './CommandPalette';
import { AuditPanel } from './AuditPanel';
import { CanvasStage } from './CanvasStage';
import { DevPanel } from './DevPanel';
import { Inspector } from './Inspector';
import { LayersPanel } from './LayersPanel';
import { PagesPanel } from './PagesPanel';
import { StatusBar } from './StatusBar';
import { TextEditOverlay } from './TextEditOverlay';
import { Toolbar } from './Toolbar';
import { VectorChatPanel } from './VectorChatPanel';
import { ContextMenu, type ContextMenuEntry } from '@grove/ui';
import { isBooleanEligible } from './booleanOps';
import { listComponents } from './components';
import { auditDocument } from './designLint';
import { layerIssueMarks, markersForIssues, toDesignIssues } from './designIssues';
import { type Point, type TextShape, type PathShape } from './types';

export function VectorEditorInner({
  sidebarOpen = true,
  onToggleSidebar,
}: {
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}) {
  const { state, actions } = useEditor();
  const [sidebarFilter, setSidebarFilter] = useState('');
  const [auditHoverId, setAuditHoverId] = useState<string | null>(null);
  const [auditPreset, setAuditPreset] = useState<'recommended' | 'strict' | 'accessibility'>('recommended');

  const auditIssues = useMemo(
    () =>
      state.auditOpen
        ? toDesignIssues(auditDocument(state.doc, { preset: auditPreset }).messages, state.activePageId)
        : [],
    [state.auditOpen, state.doc, state.activePageId, auditPreset]
  );
  const auditMarkers = useMemo(() => markersForIssues(auditIssues), [auditIssues]);
  const auditLayerMarks = useMemo(
    () => (state.auditOpen ? layerIssueMarks(auditIssues, state.doc.shapes) : new Map()),
    [state.auditOpen, auditIssues, state.doc.shapes]
  );

  // Canvas Interaction Hook
  const interaction = useCanvasInteraction({
    stageRef: state.stageRef,
    docRef: state.docRef,
    viewRef: state.viewRef,
    selectedRef: state.selectedRef,
    tool: state.tool,
    spaceDown: state.spaceDown,
    setDoc: state.setDoc,
    setSelectedIds: state.setSelectedIds,
    setPan: state.setPan,
    setTool: state.setTool,
    toCanvas: actions.toCanvas,
    pushHistory: state.history.push,
    onTextCreated: state.setEditingTextId,
  });

  // Code Sync Hook
  const codeSync = useCodeSync({
    doc: state.doc,
    selectedShapes: state.selectedShapes,
    selectedIds: state.selectedIds,
    docRef: state.docRef,
    selectedRef: state.selectedRef,
    setDoc: state.setDoc,
    setSelectedIds: state.setSelectedIds,
    pushHistory: state.history.push,
  });

  // Shortcuts
  useEditorShortcuts({ state, actions, interaction });

  // Command Palette
  const palette = useCommandPalette();

  const actionContext = useMemo(() => {
    return {
      state: {
        selectedCount: state.selectedIds.length,
        selectedTypes: state.selectedTypes,
        tool: state.tool,
        pageCount: state.file.pages.length,
        canUndo: state.history.canUndo,
        canRedo: state.history.canRedo,
        activePageId: state.activePageId,
        chatOpen: state.chatOpen,
        devMode: state.devMode,
        auditOpen: state.auditOpen,
      },
      actions,
      close: palette.close,
    };
  }, [state, actions, palette.close]);

  // Context Menu builder helpers
  const buildSelectionMenu = (): ContextMenuEntry[] => {
    const count = state.selectedShapes.length;
    const multi = count > 1;
    const canBoolean = count >= 2 && state.selectedShapes.every(isBooleanEligible);
    return [
      { type: 'item', label: 'Couper', icon: <Scissors size={13} />, shortcut: '⌘X', onSelect: actions.cutSelection },
      { type: 'item', label: 'Copier', icon: <Copy size={13} />, shortcut: '⌘C', onSelect: actions.copySelection },
      {
        type: 'item',
        label: 'Dupliquer',
        icon: <CopyPlus size={13} />,
        shortcut: '⌘D',
        onSelect: actions.duplicateSelection,
      },
      {
        type: 'item',
        label: 'Copier en SVG',
        icon: <Code2 size={13} />,
        onSelect: actions.copySvg,
      },
      { type: 'separator' },
      {
        type: 'item',
        label: 'Grouper la sélection',
        icon: <GroupIcon size={13} />,
        shortcut: '⌘G',
        disabled: count < 2,
        onSelect: actions.groupSelection,
      },
      {
        type: 'item',
        label: 'Dégrouper',
        icon: <Ungroup size={13} />,
        shortcut: '⇧⌘G',
        disabled: !state.selectedShapes.some((s) => s.type === 'group'),
        onSelect: actions.ungroupSelection,
      },
      {
        type: 'item',
        label: 'Auto layout',
        icon: <LayoutGrid size={13} />,
        shortcut: '⇧A',
        onSelect: actions.addAutoLayout,
      },
      {
        type: 'item',
        label: 'Créer un composant',
        icon: <ComponentIcon size={13} />,
        shortcut: '⌥⌘K',
        disabled: !(
          count === 1 &&
          (state.selectedShapes[0].type === 'frame' || state.selectedShapes[0].type === 'group') &&
          !state.selectedShapes[0].isComponent
        ),
        onSelect: actions.createComponent,
      },
      {
        type: 'item',
        label: 'Détacher l’instance',
        icon: <Unlink size={13} />,
        shortcut: '⌥⌘B',
        disabled: !state.selectedShapes.some((s) => s.type === 'instance'),
        onSelect: actions.detachInstance,
      },
      { type: 'separator' },
      { type: 'label', label: 'Opérations booléennes' },
      {
        type: 'actions',
        items: [
          {
            icon: <Combine size={14} />,
            label: 'Union',
            disabled: !canBoolean,
            onSelect: () => actions.applyBoolean('union'),
          },
          {
            icon: <SquareMinus size={14} />,
            label: 'Soustraction',
            disabled: !canBoolean,
            onSelect: () => actions.applyBoolean('subtract'),
          },
          {
            icon: <Blend size={14} />,
            label: 'Intersection',
            disabled: !canBoolean,
            onSelect: () => actions.applyBoolean('intersect'),
          },
          {
            icon: <Shapes size={14} />,
            label: 'Exclusion',
            disabled: !canBoolean,
            onSelect: () => actions.applyBoolean('exclude'),
          },
        ],
      },
      { type: 'separator' },
      { type: 'label', label: 'Disposition' },
      {
        type: 'actions',
        items: [
          { icon: <BringToFront size={14} />, label: 'Premier plan (])', onSelect: () => actions.reorderSelection(1, true) },
          { icon: <ChevronUp size={14} />, label: 'Avancer (⌘])', onSelect: () => actions.reorderSelection(1) },
          { icon: <ChevronDown size={14} />, label: 'Reculer (⌘[)', onSelect: () => actions.reorderSelection(-1) },
          { icon: <SendToBack size={14} />, label: 'Arrière-plan ([)', onSelect: () => actions.reorderSelection(-1, true) },
          { icon: <FlipHorizontal2 size={14} />, label: 'Retourner horizontalement (⇧H)', onSelect: () => actions.flipSelection('h') },
          { icon: <FlipVertical2 size={14} />, label: 'Retourner verticalement (⇧V)', onSelect: () => actions.flipSelection('v') },
        ],
      },
      { type: 'label', label: multi ? 'Alignement (sélection)' : 'Alignement (plan de travail)' },
      {
        type: 'actions',
        items: [
          { icon: <AlignStartVertical size={14} />, label: 'Aligner à gauche', onSelect: () => actions.alignSelection('left') },
          { icon: <AlignCenterVertical size={14} />, label: 'Centrer horizontalement', onSelect: () => actions.alignSelection('center') },
          { icon: <AlignEndVertical size={14} />, label: 'Aligner à droite', onSelect: () => actions.alignSelection('right') },
          { icon: <AlignStartHorizontal size={14} />, label: 'Aligner en haut', onSelect: () => actions.alignSelection('top') },
          { icon: <AlignCenterHorizontal size={14} />, label: 'Centrer verticalement', onSelect: () => actions.alignSelection('middle') },
          { icon: <AlignEndHorizontal size={14} />, label: 'Aligner en bas', onSelect: () => actions.alignSelection('bottom') },
          {
            icon: <AlignHorizontalSpaceBetween size={14} />,
            label: 'Distribuer horizontalement',
            disabled: count < 3,
            onSelect: () => actions.distributeSelection('h'),
          },
          {
            icon: <AlignVerticalSpaceBetween size={14} />,
            label: 'Distribuer verticalement',
            disabled: count < 3,
            onSelect: () => actions.distributeSelection('v'),
          },
        ],
      },
      { type: 'separator' },
      { type: 'item', label: 'Verrouiller', icon: <Lock size={13} />, shortcut: '⇧⌘L', onSelect: actions.lockSelection },
      { type: 'item', label: 'Masquer', icon: <EyeOff size={13} />, shortcut: '⇧⌘H', onSelect: actions.hideSelection },
      { type: 'separator' },
      {
        type: 'item',
        label: multi ? `Supprimer ${count} formes` : 'Supprimer',
        icon: <Trash2 size={13} />,
        shortcut: '⌫',
        danger: true,
        onSelect: actions.deleteSelection,
      },
    ];
  };

  const buildCanvasMenu = (point: Point): ContextMenuEntry[] => [
    {
      type: 'item',
      label: 'Coller ici',
      icon: <ClipboardPaste size={13} />,
      shortcut: '⌘V',
      disabled: state.clipboardRef.current.length === 0,
      onSelect: () => actions.pasteClipboard(point),
    },
    { type: 'separator' },
    {
      type: 'item',
      label: 'Tout sélectionner',
      icon: <SquareDashedMousePointer size={13} />,
      shortcut: '⌘A',
      onSelect: actions.selectAll,
    },
    { type: 'item', label: 'Ajuster la vue', icon: <Expand size={13} />, shortcut: '⇧1', onSelect: actions.fitView },
    ...(listComponents(state.docRef.current.shapes).length > 0
      ? ([
          { type: 'separator' },
          { type: 'label', label: 'Insérer un composant' },
          ...listComponents(state.docRef.current.shapes).map((master) => ({
            type: 'item' as const,
            label: master.name,
            icon: <ComponentIcon size={13} />,
            onSelect: () => actions.insertComponentInstance(master, point),
          })),
        ] as ContextMenuEntry[])
      : []),
    { type: 'separator' },
    { type: 'item', label: 'Copier le document en SVG', icon: <Copy size={13} />, onSelect: actions.copySvg },
    { type: 'item', label: 'Copier au format .pen (OpenPencil)', icon: <Copy size={13} />, onSelect: actions.copyPen },
    { type: 'item', label: 'Exporter en .pen (OpenPencil)', icon: <Download size={13} />, onSelect: actions.exportPen },
    { type: 'item', label: 'Exporter en .svg', icon: <Download size={13} />, onSelect: actions.exportSvg },
    { type: 'item', label: 'Exporter en .png (2x)', icon: <Download size={13} />, onSelect: () => actions.exportPng(2) },
  ];

  const singleLine =
    state.selectedShapes.length === 1 && state.selectedShapes[0].type === 'line' ? state.selectedShapes[0] : null;
  const cursor =
    state.tool === 'pan' || state.spaceDown
      ? 'grab'
      : state.tool === 'select'
        ? 'default'
        : state.tool === 'text'
          ? 'text'
          : 'crosshair';

  const editing = state.editingTextId
    ? (state.doc.shapes.find(
        (s): s is TextShape => s.id === state.editingTextId && s.type === 'text'
      ) ?? null)
    : null;

  const paletteExtraActions = useMemo<Action[]>(() => {
    const items: Action[] = [];
    if (onToggleSidebar) {
      items.push({
        id: 'vec-toggle-sidebar',
        label: sidebarOpen ? 'Masquer la barre latérale' : 'Afficher la barre latérale',
        group: 'Affichage',
        shortcut: '⌘B',
        keywords: ['sidebar', 'calques', 'pages', 'panneau'],
        run: () => onToggleSidebar(),
      });
    }
    for (const page of state.file.pages) {
      items.push({
        id: `vec-page-${page.id}`,
        label: `Aller à la page : ${page.name}`,
        description: page.id === state.activePageId ? 'Page active' : undefined,
        group: 'Pages',
        keywords: ['page', page.name],
        run: () => actions.switchPage(page.id),
      });
    }
    for (const shape of state.doc.shapes.slice(0, 60)) {
      items.push({
        id: `vec-layer-${shape.id}`,
        label: `Sélectionner calque : ${shape.name}`,
        description: shape.type,
        group: 'Édition',
        keywords: ['calque', 'layer', shape.name, shape.type],
        run: () => actions.selectOne(shape.id, false),
      });
    }
    return items;
  }, [actions, onToggleSidebar, sidebarOpen, state.activePageId, state.doc.shapes, state.file.pages]);

  const filteredPages = useMemo(() => {
    const q = sidebarFilter.trim().toLowerCase();
    if (!q) return state.file.pages;
    const matches = state.file.pages.filter((p) => p.name.toLowerCase().includes(q));
    return matches.length > 0 ? matches : state.file.pages;
  }, [sidebarFilter, state.file.pages]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        {state.chatOpen && (
          <div className="w-72 flex-shrink-0 border-r border-border bg-card/40">
            <VectorChatPanel
              getContext={actions.buildAgentContext}
              onApplySvg={actions.applyAgentSvg}
              onExecuteAiTool={actions.executeAiTool}
              onClose={() => state.setChatOpen(false)}
            />
          </div>
        )}
        {sidebarOpen && (
          <div className="flex w-52 flex-shrink-0 flex-col border-r border-border bg-card/40">
            <div className="flex h-10 flex-shrink-0 items-center gap-1.5 border-b border-border px-2">
              <button
                onClick={actions.onBack}
                title="Retour aux brouillons"
                className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <ChevronLeft size={14} />
              </button>
              {state.editingName ? (
                <input
                  autoFocus
                  value={state.nameDraft}
                  onChange={(e) => state.setNameDraft(e.target.value)}
                  onBlur={() => {
                    const name = state.nameDraft.trim();
                    if (name) actions.updateFile((f) => ({ ...f, name }));
                    state.setEditingName(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                    if (e.key === 'Escape') state.setEditingName(false);
                    e.stopPropagation();
                  }}
                  className="min-w-0 flex-1 rounded border border-border bg-background px-1 py-0.5 text-[11px] text-foreground outline-none focus:border-primary"
                />
              ) : (
                <button
                  onDoubleClick={() => {
                    state.setNameDraft(state.file.name);
                    state.setEditingName(true);
                  }}
                  title="Double-cliquez pour renommer"
                  className="min-w-0 flex-1 truncate text-left text-[11px] font-medium"
                >
                  {state.file.name}
                </button>
              )}
              <span
                title={state.saved ? 'Enregistré' : 'Enregistrement…'}
                className={cn(
                  'h-1.5 w-1.5 flex-shrink-0 rounded-full transition-colors',
                  state.saved ? 'bg-emerald-500' : 'bg-amber-400'
                )}
              />
              <button
                onClick={() => state.setChatOpen((v) => !v)}
                title="Assistant IA — discutez avec un agent qui voit le canvas"
                className={cn(
                  'flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md transition-colors',
                  state.chatOpen
                    ? 'bg-primary/15 text-primary-text'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                <MessageSquare size={13} />
              </button>
              {onToggleSidebar && (
                <button
                  type="button"
                  onClick={onToggleSidebar}
                  title="Masquer la barre latérale (⌘B)"
                  aria-label="Masquer la barre latérale"
                  className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <PanelLeftClose size={13} />
                </button>
              )}
            </div>
            <div className="shrink-0 border-b border-border px-2 py-1.5">
              <SidebarSearchInput
                value={sidebarFilter}
                onChange={setSidebarFilter}
                placeholder="Filtrer pages & calques…"
                ariaLabel="Filtrer les pages et calques"
                onOpenQuickSearch={palette.open}
              />
            </div>
            <PagesPanel
              pages={filteredPages}
              activePageId={state.activePageId}
              onSwitch={actions.switchPage}
              onAdd={actions.addPage}
              onRename={(id: string, name: string) =>
                actions.updateFile((f) => ({
                  ...f,
                  pages: f.pages.map((p) => (p.id === id ? { ...p, name } : p)),
                }))
              }
              onDelete={actions.deletePage}
            />
            <div className="min-h-0 flex-1">
              <LayersPanel
                shapes={state.doc.shapes}
                selectedIds={state.selectedIds}
                filterQuery={sidebarFilter}
                onSelect={actions.selectOne}
                onRename={(id, name) => actions.updateShapeById(id, (s) => ({ ...s, name }))}
                onToggleVisible={(id) => actions.updateShapeById(id, (s) => ({ ...s, visible: !s.visible }))}
                onToggleLocked={(id) => actions.updateShapeById(id, (s) => ({ ...s, locked: !s.locked }))}
                onReorder={(from, to) => {
                  state.history.push(state.docRef.current);
                  state.setDoc((d) => {
                    const shapes = [...d.shapes];
                    const [moved] = shapes.splice(from, 1);
                    shapes.splice(to, 0, moved);
                    return { ...d, shapes };
                  });
                }}
                onInsertComponent={(master) => actions.insertComponentInstance(master)}
                issueMarks={auditLayerMarks}
                onContextMenu={(id, e) => {
                  if (!state.selectedRef.current.includes(id)) state.setSelectedIds([id]);
                  state.setMenu({ x: e.clientX, y: e.clientY, point: { x: 0, y: 0 }, hasTarget: true });
                }}
              />
            </div>
          </div>
        )}

        <div className="relative flex min-w-0 flex-1">
          {!sidebarOpen && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              title="Afficher la barre latérale (⌘B)"
              aria-label="Afficher la barre latérale"
              className="absolute top-3 left-3 z-20 flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card/90 text-muted-foreground shadow-md backdrop-blur-sm transition-colors hover:bg-card hover:text-foreground"
            >
              <PanelLeft size={14} />
            </button>
          )}
          <CanvasStage
            stageRef={state.stageRef}
            doc={state.doc}
            zoom={state.zoom}
            pan={state.pan}
            cursor={cursor}
            selectionBBox={state.selectionBBox}
            singleLine={singleLine}
            marquee={interaction.marquee}
            guides={interaction.guides}
            measurement={interaction.measurement}
            pen={interaction.pen}
            dropTargetId={interaction.dropTargetId}
            editingShapeId={state.editingTextId}
            editingPath={state.editingPathId ? (state.selectedShapes.find(s => s.id === state.editingPathId) as PathShape || null) : null}
            selectedNodeIndex={state.selectedNodeIndex}
            auditMarkers={auditMarkers}
            auditHoverId={state.auditOpen ? auditHoverId : null}
            onSelectIssue={(id) => actions.selectOne(id, false)}
            onPointerDown={interaction.handlePointerDown}
            onPointerMove={interaction.handlePointerMove}
            onPointerUp={interaction.handlePointerUp}
            onDoubleClick={actions.handleDoubleClick}
            onContextMenu={actions.handleContextMenu}
            onStartResize={interaction.startResize}
            onStartLineEndpoint={interaction.startLineEndpoint}
            onStartPathAnchor={(index, e) => {
              state.setSelectedNodeIndex(index);
              if (state.editingPathId) interaction.startPathAnchor(state.editingPathId, index, e);
            }}
            onStartPathHandle={(index, e) => {
              if (state.editingPathId) interaction.startPathHandle(state.editingPathId, index, e);
            }}
          />
          {editing && (
            <TextEditOverlay
              shape={editing}
              zoom={state.zoom}
              pan={state.pan}
              onChange={actions.handleTextEdit}
              onClose={() => state.setEditingTextId(null)}
            />
          )}
          <Toolbar
            tool={state.tool}
            setTool={state.setTool}
            canUndo={state.history.canUndo}
            canRedo={state.history.canRedo}
            onUndo={state.history.undo}
            onRedo={state.history.redo}
            devMode={state.devMode}
            onToggleDevMode={actions.toggleDevMode}
            auditOpen={state.auditOpen}
            onToggleAudit={actions.toggleAudit}
            copied={state.copied}
            onCopySvg={actions.copySvg}
            onExportSvg={actions.exportSvg}
            onExportPen={actions.exportPen}
            onInsertFramePreset={actions.insertFramePreset}
          />
        </div>

        <div
          className={cn(
            'flex-shrink-0 border-l border-border bg-card/40',
            state.devMode || state.auditOpen ? 'w-80' : 'w-60'
          )}
        >
          {state.auditOpen ? (
            <AuditPanel
              doc={state.doc}
              pages={state.file.pages}
              activePageId={state.activePageId}
              selectedIds={state.selectedIds}
              preset={auditPreset}
              onPresetChange={setAuditPreset}
              onOpenIssue={(pageId, shapeId) => {
                if (pageId !== state.activePageId) {
                  actions.switchPage(pageId);
                  window.setTimeout(() => actions.selectOne(shapeId, false), 0);
                } else {
                  actions.selectOne(shapeId, false);
                }
              }}
              onApplyFix={actions.applyLintFixRequests}
              onApplyTokens={actions.applyDocumentTokens}
              onHoverIssue={setAuditHoverId}
              onClose={() => {
                setAuditHoverId(null);
                actions.toggleAudit();
              }}
            />
          ) : state.devMode ? (
            <DevPanel
              doc={state.doc}
              selectedShapes={state.selectedShapes}
              codeSync={codeSync}
              onClose={() => actions.toggleDevMode()}
            />
          ) : (
            <Inspector
              doc={state.doc}
              selectedShapes={state.selectedShapes}
              onShapesChange={(updater) => actions.commitShapes(updater, 'inspector')}
              onMoveSelectionTo={actions.moveSelectionTo}
              onResizeSelectionTo={actions.resizeSelectionTo}
              onDocChange={actions.commitDoc}
              onAlign={actions.alignSelection}
              onFlip={actions.flipSelection}
              onDetachInstance={actions.detachInstance}
              onOverrideChange={actions.updateInstanceOverride}
              copied={state.copied}
              onCopySvg={actions.copySvg}
              onExportSvg={actions.exportSvg}
              onExportPng={actions.exportPng}
            />
          )}
        </div>
      </div>

      <StatusBar
        doc={state.doc}
        selectedCount={state.selectedShapes.length}
        zoom={state.zoom}
        onZoomBy={(f) => actions.zoomBy(f)}
        onFitView={actions.fitView}
      />

      {state.menu && (
        <ContextMenu
          x={state.menu.x}
          y={state.menu.y}
          entries={
            state.menu.hasTarget && state.selectedShapes.length > 0
              ? buildSelectionMenu()
              : buildCanvasMenu(state.menu.point)
          }
          onClose={() => state.setMenu(null)}
        />
      )}

      {/* Render Command Palette */}
      <CommandPalette
        isOpen={palette.isOpen}
        onClose={palette.close}
        recent={palette.recent}
        addRecent={palette.addRecent}
        actionContext={actionContext}
        extraActions={paletteExtraActions}
      />
    </div>
  );
}

export interface VectorEditorProps {
  file: VectorFile;
  onBack: () => void;
  updateFile: (updater: (f: VectorFile) => VectorFile) => void;
  sidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}

export function VectorEditor({
  file,
  onBack,
  updateFile,
  sidebarOpen = true,
  onToggleSidebar,
}: VectorEditorProps) {
  const state = useEditorState({ file });
  const persistence = useEditorPersistence({ state, updateFile });
  const editorChat = useEditorChat({ state });
  const editorActions = useEditorActions({ state, persistence, onBack });

  const value: EditorContextValue = useMemo(
    () => ({
      state,
      actions: {
        ...editorActions,
        ...persistence,
        ...editorChat,
        updateFile,
      },
    }),
    [state, persistence, editorChat, editorActions, updateFile]
  );

  return (
    <EditorProvider value={value}>
      <VectorEditorInner sidebarOpen={sidebarOpen} onToggleSidebar={onToggleSidebar} />
    </EditorProvider>
  );
}
