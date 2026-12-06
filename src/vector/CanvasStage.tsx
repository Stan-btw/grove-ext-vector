/**
 * Vector Studio — the canvas: artboard, shapes, selection overlay with resize
 * handles, line endpoint handles and marquee. Pure rendering; all pointer
 * logic lives in useCanvasInteraction.
 */

import React from 'react';
import { penNodesToPathData, shapeBBox } from './geometry';
import { HANDLE_CURSORS, type HandleId, type Point } from './interactions';
import { renderShape } from './renderShape';
import type { PenState } from './useCanvasInteraction';
import type { DistanceMeasurement } from './distanceMeasurement';
import type { DesignIssueMarker } from './designIssues';
import { shapeChildren, type BBox, type LineShape, type PathShape, type VectorDocument, type VectorShape } from './types';

/** Bounding box of the shape with `id`, searched recursively. */
function bboxOf(shapes: VectorShape[], id: string): BBox | null {
  for (const shape of shapes) {
    if (shape.id === id) return shapeBBox(shape);
    const children = shapeChildren(shape);
    if (children) {
      const nested = bboxOf(children, id);
      if (nested) return nested;
    }
  }
  return null;
}

interface CanvasStageProps {
  stageRef: React.RefObject<HTMLDivElement>;
  doc: VectorDocument;
  zoom: number;
  pan: Point;
  cursor: string;
  selectionBBox: BBox | null;
  singleLine: LineShape | null;
  marquee: BBox | null;
  guides: { vLines: number[]; hLines: number[] } | null;
  /** Alt-hover distance measurement overlay (Figma style). */
  measurement?: DistanceMeasurement | null;
  /** In-progress pen path preview. */
  pen: PenState | null;
  /** Frame highlighted as the drop target during a drag. */
  dropTargetId: string | null;
  /** Shape being edited inline (hidden from SVG rendering). */
  editingShapeId: string | null;
  /** Path currently in node-edit mode (anchors/handles overlay), if any. */
  editingPath: PathShape | null;
  /** Anchor index picked in the editing path (Backspace deletes it). */
  selectedNodeIndex: number | null;
  /** Lint markers shown while the Audit panel is open. */
  auditMarkers?: DesignIssueMarker[];
  /** Layer highlighted from the Audit panel hover. */
  auditHoverId?: string | null;
  onSelectIssue?: (shapeId: string) => void;
  onPointerDown: (e: React.PointerEvent) => void;
  onPointerMove: (e: React.PointerEvent) => void;
  onPointerUp: () => void;
  onDoubleClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onStartResize: (handle: HandleId, e: React.PointerEvent) => void;
  onStartLineEndpoint: (which: 1 | 2, id: string, e: React.PointerEvent) => void;
  onStartPathAnchor: (index: number, e: React.PointerEvent) => void;
  onStartPathHandle: (index: number, e: React.PointerEvent) => void;
}

function handlePositions(box: BBox): Array<[HandleId, number, number]> {
  return [
    ['nw', box.x, box.y],
    ['n', box.x + box.width / 2, box.y],
    ['ne', box.x + box.width, box.y],
    ['e', box.x + box.width, box.y + box.height / 2],
    ['se', box.x + box.width, box.y + box.height],
    ['s', box.x + box.width / 2, box.y + box.height],
    ['sw', box.x, box.y + box.height],
    ['w', box.x, box.y + box.height / 2],
  ];
}

export function CanvasStage({
  stageRef,
  doc,
  zoom,
  pan,
  cursor,
  selectionBBox,
  singleLine,
  marquee,
  guides,
  measurement,
  pen,
  dropTargetId,
  editingShapeId,
  editingPath,
  selectedNodeIndex,
  auditMarkers = [],
  auditHoverId = null,
  onSelectIssue,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onDoubleClick,
  onContextMenu,
  onStartResize,
  onStartLineEndpoint,
  onStartPathAnchor,
  onStartPathHandle,
}: CanvasStageProps) {
  const handleSize = 8 / zoom;
  const dropBox = dropTargetId ? bboxOf(doc.shapes, dropTargetId) : null;

  return (
    <div
      ref={stageRef}
      className="relative min-w-0 flex-1 overflow-hidden"
      style={{
        cursor,
        backgroundImage:
          'radial-gradient(circle, color-mix(in srgb, var(--foreground) 7%, transparent) 1px, transparent 1px)',
        backgroundSize: `${24 * zoom}px ${24 * zoom}px`,
        backgroundPosition: `${pan.x}px ${pan.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      <svg className="absolute inset-0 h-full w-full">
        <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
          {/* Infinite canvas: no artboard. The page is just whatever shapes
              live here; frames provide bounded surfaces. */}
          {doc.shapes.map((shape) => renderShape(shape, editingShapeId ?? undefined, doc.shapes))}

          {/* Drag-to-reparent: highlight the frame the selection would drop into */}
          {dropBox && (
            <rect
              x={dropBox.x}
              y={dropBox.y}
              width={dropBox.width}
              height={dropBox.height}
              fill="color-mix(in srgb, var(--primary) 8%, transparent)"
              stroke="var(--primary)"
              strokeWidth={2 / zoom}
              pointerEvents="none"
            />
          )}

          {/* Frame name labels (top-level frames, screen-fixed size) */}
          {doc.shapes.map((shape) =>
            (shape.type === 'frame' || shape.type === 'instance') && shape.visible ? (
              <text
                key={`label-${shape.id}`}
                x={shape.x}
                y={shape.y - 6 / zoom}
                fontSize={11 / zoom}
                fontFamily="Geist, sans-serif"
                fill="color-mix(in srgb, var(--foreground) 55%, transparent)"
                style={{ pointerEvents: 'none', userSelect: 'none' }}
              >
                {shape.name}
              </text>
            ) : null
          )}

          {/* Lint markers (errors/warnings) and hover highlight from the Audit panel */}
          {auditMarkers.map((marker) => {
            const box = bboxOf(doc.shapes, marker.nodeId);
            if (!box) return null;
            const color = marker.severity === 'error' ? '#ef4444' : '#f59e0b';
            const radius = 6 / zoom;
            return (
              <g
                key={`issue-${marker.nodeId}`}
                transform={`translate(${box.x + box.width} ${box.y})`}
                style={{ cursor: 'pointer' }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  onSelectIssue?.(marker.nodeId);
                }}
              >
                <circle r={radius} fill={color} stroke="var(--background)" strokeWidth={1.25 / zoom} />
                <text
                  x={0}
                  y={2.5 / zoom}
                  textAnchor="middle"
                  fill="#fff"
                  fontSize={7 / zoom}
                  fontWeight="700"
                  fontFamily="Inter, sans-serif"
                  style={{ pointerEvents: 'none', userSelect: 'none' }}
                >
                  {marker.count}
                </text>
              </g>
            );
          })}
          {auditHoverId && (() => {
            const box = bboxOf(doc.shapes, auditHoverId);
            if (!box) return null;
            return (
              <rect
                x={box.x}
                y={box.y}
                width={box.width}
                height={box.height}
                fill="color-mix(in srgb, #ef4444 8%, transparent)"
                stroke="#ef4444"
                strokeWidth={1.5 / zoom}
                strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                pointerEvents="none"
              />
            );
          })()}

          {/* Pen tool preview */}
          {pen && pen.nodes.length > 0 && (
            <g>
              <path
                d={penNodesToPathData(pen.nodes, false)}
                fill="none"
                stroke="var(--primary)"
                strokeWidth={1.5 / zoom}
              />
              {pen.cursor && (
                <line
                  x1={pen.nodes[pen.nodes.length - 1].x}
                  y1={pen.nodes[pen.nodes.length - 1].y}
                  x2={pen.cursor.x}
                  y2={pen.cursor.y}
                  stroke="var(--primary)"
                  strokeWidth={1 / zoom}
                  strokeDasharray={`${4 / zoom} ${3 / zoom}`}
                />
              )}
              {pen.nodes.map((node, i) => (
                <circle
                  key={i}
                  cx={node.x}
                  cy={node.y}
                  r={(i === 0 ? 4.5 : 3.5) / zoom}
                  fill={i === 0 ? 'var(--primary)' : 'var(--background)'}
                  stroke="var(--primary)"
                  strokeWidth={1.25 / zoom}
                />
              ))}
            </g>
          )}

          {/* Path node editing: draggable anchors + bezier handles */}
          {editingPath?.nodes && (
            <g>
              {editingPath.nodes.map(
                (node, i) =>
                  node.hx !== undefined &&
                  node.hy !== undefined && (
                    <g key={`handle-${i}`}>
                      <line
                        x1={node.x}
                        y1={node.y}
                        x2={node.hx}
                        y2={node.hy}
                        stroke="var(--primary)"
                        strokeWidth={1 / zoom}
                        strokeDasharray={`${3 / zoom} ${2 / zoom}`}
                      />
                      <circle
                        cx={node.hx}
                        cy={node.hy}
                        r={3.5 / zoom}
                        fill="var(--background)"
                        stroke="var(--primary)"
                        strokeWidth={1.25 / zoom}
                        style={{ cursor: 'move' }}
                        onPointerDown={(e) => onStartPathHandle(i, e)}
                      />
                    </g>
                  )
              )}
              {editingPath.nodes.map((node, i) => (
                <rect
                  key={`anchor-${i}`}
                  x={node.x - handleSize / 2}
                  y={node.y - handleSize / 2}
                  width={handleSize}
                  height={handleSize}
                  fill={i === selectedNodeIndex ? 'var(--primary)' : 'var(--background)'}
                  stroke="var(--primary)"
                  strokeWidth={1.25 / zoom}
                  style={{ cursor: 'move' }}
                  onPointerDown={(e) => onStartPathAnchor(i, e)}
                />
              ))}
            </g>
          )}

          {/* Smart guides */}
          {guides && (
            <g>
              {guides.vLines.map((x) => (
                <line
                  key={`v${x}`}
                  x1={x}
                  y1={-100000}
                  x2={x}
                  y2={100000}
                  stroke="#ef4444"
                  strokeWidth={1 / zoom}
                />
              ))}
              {guides.hLines.map((y) => (
                <line
                  key={`h${y}`}
                  x1={-100000}
                  y1={y}
                  x2={100000}
                  y2={y}
                  stroke="#ef4444"
                  strokeWidth={1 / zoom}
                />
              ))}
            </g>
          )}

          {/* Selection overlay with resize handles (hidden while editing a path's nodes) */}
          {selectionBBox && !singleLine && !editingPath && (
            <g>
              <rect
                x={selectionBBox.x}
                y={selectionBBox.y}
                width={selectionBBox.width}
                height={selectionBBox.height}
                fill="none"
                stroke="var(--primary)"
                strokeWidth={1.5 / zoom}
              />
              {handlePositions(selectionBBox).map(([handle, hx, hy]) => (
                <rect
                  key={handle}
                  x={hx - handleSize / 2}
                  y={hy - handleSize / 2}
                  width={handleSize}
                  height={handleSize}
                  fill="var(--background)"
                  stroke="var(--primary)"
                  strokeWidth={1.25 / zoom}
                  style={{ cursor: HANDLE_CURSORS[handle] }}
                  onPointerDown={(e) => onStartResize(handle, e)}
                />
              ))}
            </g>
          )}

          {/* Line endpoint handles */}
          {singleLine && (
            <g>
              <line
                x1={singleLine.x1}
                y1={singleLine.y1}
                x2={singleLine.x2}
                y2={singleLine.y2}
                stroke="var(--primary)"
                strokeWidth={1 / zoom}
                strokeDasharray={`${4 / zoom} ${3 / zoom}`}
              />
              {([1, 2] as const).map((which) => (
                <circle
                  key={which}
                  cx={which === 1 ? singleLine.x1 : singleLine.x2}
                  cy={which === 1 ? singleLine.y1 : singleLine.y2}
                  r={handleSize / 1.6}
                  fill="var(--background)"
                  stroke="var(--primary)"
                  strokeWidth={1.25 / zoom}
                  style={{ cursor: 'move' }}
                  onPointerDown={(e) => onStartLineEndpoint(which, singleLine.id, e)}
                />
              ))}
            </g>
          )}

          {/* Marquee */}
          {marquee && (
            <rect
              x={marquee.x}
              y={marquee.y}
              width={marquee.width}
              height={marquee.height}
              fill="color-mix(in srgb, var(--primary) 12%, transparent)"
              stroke="var(--primary)"
              strokeWidth={1 / zoom}
            />
          )}

          {/* Alt-hover Distance Measurement Overlay (Figma & OpenPencil style) */}
          {measurement && (
            <g pointerEvents="none">
              {/* Highlight hovered target */}
              <rect
                x={measurement.targetBox.x}
                y={measurement.targetBox.y}
                width={measurement.targetBox.width}
                height={measurement.targetBox.height}
                fill="none"
                stroke="#f43f5e"
                strokeWidth={1.5 / zoom}
                strokeDasharray={`${4 / zoom} ${3 / zoom}`}
              />
              {measurement.segments.map((seg) => {
                const tick = 4 / zoom;
                const isH = seg.axis === 'horizontal';
                return (
                  <g key={seg.id}>
                    <line
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke="#f43f5e"
                      strokeWidth={1.25 / zoom}
                    />
                    {isH ? (
                      <>
                        <line x1={seg.x1} y1={seg.y1 - tick} x2={seg.x1} y2={seg.y1 + tick} stroke="#f43f5e" strokeWidth={1.25 / zoom} />
                        <line x1={seg.x2} y1={seg.y2 - tick} x2={seg.x2} y2={seg.y2 + tick} stroke="#f43f5e" strokeWidth={1.25 / zoom} />
                      </>
                    ) : (
                      <>
                        <line x1={seg.x1 - tick} y1={seg.y1} x2={seg.x1 + tick} y2={seg.y1} stroke="#f43f5e" strokeWidth={1.25 / zoom} />
                        <line x1={seg.x2 - tick} y1={seg.y2} x2={seg.x2 + tick} y2={seg.y2} stroke="#f43f5e" strokeWidth={1.25 / zoom} />
                      </>
                    )}
                    <g transform={`translate(${seg.labelPosition.x}, ${seg.labelPosition.y})`}>
                      <rect
                        x={-14 / zoom}
                        y={-8 / zoom}
                        width={28 / zoom}
                        height={16 / zoom}
                        rx={4 / zoom}
                        fill="#f43f5e"
                      />
                      <text
                        x={0}
                        y={3.5 / zoom}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize={9.5 / zoom}
                        fontWeight="600"
                        fontFamily="Inter, sans-serif"
                      >
                        {seg.distance}
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          )}
        </g>
      </svg>
    </div>
  );
}
