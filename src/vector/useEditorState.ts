import { useState, useRef, useMemo } from 'react';
import type { VectorDocument, VectorShape, VectorTool, Point, ShapeType } from './types';
import type { VectorFile } from './persistence';
import { useHistory } from './useHistory';
import { collectShapesDeep } from './types';
import { shapeBBox, unionBBox } from './geometry';

export interface UseEditorStateProps {
  file: VectorFile;
}

export function useEditorState({ file }: UseEditorStateProps) {
  const [doc, setDoc] = useState<VectorDocument>(
    () => (file.pages.find((p) => p.id === file.activePageId) ?? file.pages[0]).doc
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [tool, setTool] = useState<VectorTool>('select');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [devMode, setDevMode] = useState(false);
  const [auditOpen, setAuditOpen] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; point: Point; hasTarget: boolean } | null>(
    null
  );

  const clipboardRef = useRef<VectorShape[]>([]);
  const stageRef = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const viewRef = useRef({ zoom, pan });
  viewRef.current = { zoom, pan };
  const selectedRef = useRef(selectedIds);
  selectedRef.current = selectedIds;

  const selectedShapes = useMemo(
    () => collectShapesDeep(doc.shapes, new Set(selectedIds)),
    [doc.shapes, selectedIds]
  );
  const selectionBBox = useMemo(
    () => (selectedShapes.length ? unionBBox(selectedShapes.map(shapeBBox)) : null),
    [selectedShapes]
  );

  const history = useHistory(docRef, setDoc);

  const [activePageId, setActivePageId] = useState(
    () => (file.pages.find((p) => p.id === file.activePageId) ?? file.pages[0]).id
  );
  const activePageIdRef = useRef(activePageId);
  activePageIdRef.current = activePageId;
  const [saved, setSaved] = useState(true);
  const lastSavedDocRef = useRef(doc);

  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState(file.name);

  const [chatOpen, setChatOpen] = useState(false);
  const fileRef = useRef(file);
  fileRef.current = file;

  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const editingTextIdRef = useRef(editingTextId);
  editingTextIdRef.current = editingTextId;

  const [editingPathId, setEditingPathId] = useState<string | null>(null);
  const [selectedNodeIndex, setSelectedNodeIndex] = useState<number | null>(null);

  const selectedTypes = useMemo(() => {
    return new Set(selectedShapes.map((s) => s.type));
  }, [selectedShapes]);

  return {
    doc,
    setDoc,
    selectedIds,
    setSelectedIds,
    tool,
    setTool,
    zoom,
    setZoom,
    pan,
    setPan,
    devMode,
    setDevMode,
    auditOpen,
    setAuditOpen,
    spaceDown,
    setSpaceDown,
    copied,
    setCopied,
    menu,
    setMenu,
    clipboardRef,
    stageRef,
    docRef,
    viewRef,
    selectedRef,
    selectedShapes,
    selectionBBox,
    selectedTypes,
    history,
    activePageId,
    setActivePageId,
    activePageIdRef,
    saved,
    setSaved,
    lastSavedDocRef,
    editingName,
    setEditingName,
    nameDraft,
    setNameDraft,
    chatOpen,
    setChatOpen,
    file,
    fileRef,
    editingTextId,
    setEditingTextId,
    editingTextIdRef,
    editingPathId,
    setEditingPathId,
    selectedNodeIndex,
    setSelectedNodeIndex,
  };
}

export type EditorStateReturned = ReturnType<typeof useEditorState>;
