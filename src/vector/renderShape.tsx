/** Vector Studio — read-only SVG rendering of a shape onto the canvas. */

import React from 'react';
import { findComponentMaster, resolveInstance } from './components';
import { shapeBBox } from './geometry';
import { dashArray, linearGradientCoords, type TextShape, type VectorShape } from './types';

function shapeRotationTransform(shape: VectorShape): string | undefined {
  if (!shape.rotation) return undefined;
  const box = shapeBBox(shape);
  return `rotate(${shape.rotation} ${box.x + box.width / 2} ${box.y + box.height / 2})`;
}

/** Per-shape <defs> for gradient fill and shadow/blur filter; null when plain. */
function shapeDefs(shape: VectorShape): React.ReactNode {
  const nodes: React.ReactNode[] = [];
  if (shape.gradient) {
    const stops = shape.gradient.stops.map((stop, i) => (
      <stop key={i} offset={stop.offset} stopColor={stop.color} />
    ));
    if (shape.gradient.type === 'linear') {
      const c = linearGradientCoords(shape.gradient.angle);
      nodes.push(
        <linearGradient key="grad" id={`grad-${shape.id}`} x1={c.x1} y1={c.y1} x2={c.x2} y2={c.y2}>
          {stops}
        </linearGradient>
      );
    } else {
      nodes.push(
        <radialGradient key="grad" id={`grad-${shape.id}`} cx={0.5} cy={0.5} r={0.5}>
          {stops}
        </radialGradient>
      );
    }
  }
  if (shape.shadow || shape.blur) {
    nodes.push(
      // Generous filter region so blurs and offset shadows are not clipped.
      <filter key="fx" id={`fx-${shape.id}`} x="-60%" y="-60%" width="220%" height="220%">
        {shape.blur ? <feGaussianBlur stdDeviation={shape.blur} /> : null}
        {shape.shadow ? (
          <feDropShadow
            dx={shape.shadow.x}
            dy={shape.shadow.y}
            stdDeviation={shape.shadow.blur / 2}
            floodColor={shape.shadow.color}
          />
        ) : null}
      </filter>
    );
  }
  return nodes.length > 0 ? <defs>{nodes}</defs> : null;
}

function fillPaint(shape: VectorShape): string {
  return shape.gradient ? `url(#grad-${shape.id})` : shape.fill;
}

function filterRef(shape: VectorShape): string | undefined {
  return shape.shadow || shape.blur ? `url(#fx-${shape.id})` : undefined;
}

/** Wrap `element` with the shape's defs when it has any. */
function withDefs(shape: VectorShape, element: React.ReactNode): React.ReactNode {
  const defs = shapeDefs(shape);
  if (!defs) return element;
  return (
    <g key={shape.id}>
      {defs}
      {element}
    </g>
  );
}

const TEXT_ANCHORS = { left: 'start', center: 'middle', right: 'end' } as const;

export function renderTextContent(shape: TextShape): React.ReactNode {
  const lines = shape.text.split('\n');
  if (lines.length === 1) return shape.text;
  const lineHeight = (shape.lineHeight ?? 1.2) * shape.fontSize;
  return lines.map((line, i) => (
    <tspan key={i} x={shape.x} dy={i === 0 ? 0 : lineHeight}>
      {/* A space keeps empty lines from collapsing the dy chain. */}
      {line || ' '}
    </tspan>
  ));
}

/**
 * `rootShapes` is the whole page's shape tree, needed to resolve `instance`
 * nodes against their master (which may live anywhere on the page). It is
 * threaded unchanged through recursive calls.
 */
export function renderShape(
  shape: VectorShape,
  editingId?: string,
  rootShapes: VectorShape[] = []
): React.ReactNode {
  if (!shape.visible || shape.id === editingId) return null;
  const stroke = shape.stroke !== 'none' ? shape.stroke : undefined;
  const common = {
    fill: fillPaint(shape),
    stroke,
    strokeWidth: stroke ? shape.strokeWidth : undefined,
    strokeDasharray: stroke ? dashArray(shape.dash, shape.strokeWidth) : undefined,
    opacity: shape.opacity,
    transform: shapeRotationTransform(shape),
    filter: filterRef(shape),
  };
  switch (shape.type) {
    case 'rect':
      return withDefs(
        shape,
        <rect
          key={shape.id}
          x={shape.x}
          y={shape.y}
          width={Math.max(0, shape.width)}
          height={Math.max(0, shape.height)}
          rx={shape.rx || undefined}
          {...common}
        />
      );
    case 'ellipse':
      return withDefs(
        shape,
        <ellipse
          key={shape.id}
          cx={shape.x + shape.width / 2}
          cy={shape.y + shape.height / 2}
          rx={Math.max(0, shape.width / 2)}
          ry={Math.max(0, shape.height / 2)}
          {...common}
        />
      );
    case 'line': {
      const lineStroke = shape.stroke !== 'none' ? shape.stroke : shape.fill;
      // Arrowhead: two short strokes at the (x2, y2) end.
      let head: React.ReactNode = null;
      if (shape.arrow) {
        const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
        const size = Math.max(8, shape.strokeWidth * 3.5);
        const wing = (offset: number) => ({
          x: shape.x2 - size * Math.cos(angle + offset),
          y: shape.y2 - size * Math.sin(angle + offset),
        });
        const left = wing(Math.PI / 7);
        const right = wing(-Math.PI / 7);
        head = (
          <path
            d={`M${left.x} ${left.y} L${shape.x2} ${shape.y2} L${right.x} ${right.y}`}
            fill="none"
            stroke={lineStroke}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      }
      return withDefs(
        shape,
        <g
          key={shape.id}
          opacity={shape.opacity}
          transform={shapeRotationTransform(shape)}
          filter={filterRef(shape)}
        >
          <line
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.x2}
            y2={shape.y2}
            stroke={lineStroke}
            strokeWidth={shape.strokeWidth}
            strokeDasharray={dashArray(shape.dash, shape.strokeWidth)}
            strokeLinecap="round"
          />
          {head}
        </g>
      );
    }
    case 'path':
      return withDefs(shape, <path key={shape.id} d={shape.d} {...common} />);
    case 'text':
      return withDefs(
        shape,
        <text
          key={shape.id}
          x={shape.x}
          y={shape.y}
          fontSize={shape.fontSize}
          fontFamily={shape.fontFamily}
          fontWeight={shape.fontWeight}
          textAnchor={shape.textAlign ? TEXT_ANCHORS[shape.textAlign] : undefined}
          letterSpacing={shape.letterSpacing || undefined}
          {...common}
        >
          {renderTextContent(shape)}
        </text>
      );
    case 'group':
      return withDefs(
        shape,
        <g
          key={shape.id}
          opacity={shape.opacity}
          transform={shapeRotationTransform(shape)}
          filter={filterRef(shape)}
        >
          {shape.children.map((child) => renderShape(child, editingId, rootShapes))}
        </g>
      );
    case 'instance': {
      const master = findComponentMaster(rootShapes, shape.componentId);
      if (!master) return null;
      return renderShape(resolveInstance(shape, master), editingId, rootShapes);
    }
    case 'frame': {
      const clipId = `clip-${shape.id}`;
      const body = (
        <>
          <rect
            x={shape.x}
            y={shape.y}
            width={Math.max(0, shape.width)}
            height={Math.max(0, shape.height)}
            rx={shape.rx || undefined}
            fill={fillPaint(shape)}
            stroke={stroke}
            strokeWidth={stroke ? shape.strokeWidth : undefined}
            strokeDasharray={stroke ? dashArray(shape.dash, shape.strokeWidth) : undefined}
          />
          {shape.children.map((child) => renderShape(child, editingId, rootShapes))}
        </>
      );
      return withDefs(
        shape,
        <g
          key={shape.id}
          opacity={shape.opacity}
          transform={shapeRotationTransform(shape)}
          filter={filterRef(shape)}
        >
          {shape.clip ? (
            <>
              <clipPath id={clipId}>
                <rect
                  x={shape.x}
                  y={shape.y}
                  width={Math.max(0, shape.width)}
                  height={Math.max(0, shape.height)}
                  rx={shape.rx || undefined}
                />
              </clipPath>
              <g clipPath={`url(#${clipId})`}>{body}</g>
            </>
          ) : (
            body
          )}
        </g>
      );
    }
  }
}
