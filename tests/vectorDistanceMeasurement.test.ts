import { describe, expect, it } from 'vitest';
import { computeDistanceMeasurement } from '../../src/renderer/src/views/vector/distanceMeasurement';
import type { BBox } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio Distance Measurement (Figma Alt-hover style)', () => {
  it('measures horizontal distance between disjoint shapes', () => {
    const source: BBox = { x: 100, y: 100, width: 50, height: 50 };
    const target: BBox = { x: 200, y: 100, width: 50, height: 50 };

    const measurement = computeDistanceMeasurement(source, target);
    expect(measurement.segments).toHaveLength(1);
    const seg = measurement.segments[0];
    expect(seg.axis).toBe('horizontal');
    expect(seg.distance).toBe(50); // 200 - 150 = 50
    expect(seg.x1).toBe(150);
    expect(seg.x2).toBe(200);
  });

  it('measures vertical distance between disjoint shapes', () => {
    const source: BBox = { x: 100, y: 100, width: 50, height: 50 };
    const target: BBox = { x: 100, y: 220, width: 50, height: 50 };

    const measurement = computeDistanceMeasurement(source, target);
    expect(measurement.segments).toHaveLength(1);
    const seg = measurement.segments[0];
    expect(seg.axis).toBe('vertical');
    expect(seg.distance).toBe(70); // 220 - 150 = 70
    expect(seg.y1).toBe(150);
    expect(seg.y2).toBe(220);
  });

  it('measures internal padding when source is nested inside target frame', () => {
    const frame: BBox = { x: 0, y: 0, width: 400, height: 300 };
    const child: BBox = { x: 20, y: 30, width: 100, height: 40 };

    const measurement = computeDistanceMeasurement(child, frame);
    expect(measurement.segments).toHaveLength(4); // top, bottom, left, right

    const top = measurement.segments.find((s) => s.id === 'pad-top');
    expect(top?.distance).toBe(30); // 30 - 0 = 30

    const left = measurement.segments.find((s) => s.id === 'pad-left');
    expect(left?.distance).toBe(20); // 20 - 0 = 20

    const right = measurement.segments.find((s) => s.id === 'pad-right');
    expect(right?.distance).toBe(280); // 400 - 120 = 280

    const btm = measurement.segments.find((s) => s.id === 'pad-bottom');
    expect(btm?.distance).toBe(230); // 300 - 70 = 230
  });

  it('handles diagonal disjoint shapes with both horizontal and vertical segments', () => {
    const source: BBox = { x: 0, y: 0, width: 50, height: 50 };
    const target: BBox = { x: 100, y: 100, width: 50, height: 50 };

    const measurement = computeDistanceMeasurement(source, target);
    expect(measurement.segments).toHaveLength(2); // one horizontal, one vertical
    expect(measurement.segments.some((s) => s.axis === 'horizontal' && s.distance === 50)).toBe(true);
    expect(measurement.segments.some((s) => s.axis === 'vertical' && s.distance === 50)).toBe(true);
  });
});
