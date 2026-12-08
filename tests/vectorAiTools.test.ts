import { describe, expect, it } from 'vitest';
import {
  executeCreateShape,
  executeUpdateShape,
  executeDeleteShapes,
  executeApplyLayout,
  executeGenerateComponent,
} from '../../src/renderer/src/views/vector/aiTools';
import { createDocument, type FrameShape, type RectShape, type TextShape } from '../../src/renderer/src/views/vector/types';

describe('Vector Studio AI Design Tools (OpenPencil MCP inspired)', () => {
  it('creates shapes via structured tool calls', () => {
    const doc = createDocument();
    const result = executeCreateShape(doc, {
      type: 'rect',
      name: 'Card Base',
      x: 100,
      y: 100,
      width: 250,
      height: 150,
      fill: '#18181b',
      rx: 12,
    });

    expect(result.success).toBe(true);
    expect(result.doc.shapes).toHaveLength(1);
    const rect = result.doc.shapes[0] as RectShape;
    expect(rect.name).toBe('Card Base');
    expect(rect.width).toBe(250);
    expect(rect.rx).toBe(12);
  });

  it('updates shape properties dynamically', () => {
    const doc = createDocument();
    const created = executeCreateShape(doc, {
      type: 'rect',
      name: 'Old Name',
      width: 100,
      height: 50,
    });

    const updated = executeUpdateShape(created.doc, {
      id: created.affectedIds[0],
      props: {
        name: 'New Name',
        fill: '#10b981',
      },
    });

    expect(updated.success).toBe(true);
    const shape = updated.doc.shapes[0];
    expect(shape.name).toBe('New Name');
    expect(shape.fill).toBe('#10b981');
  });

  it('applies auto-layout to frame', () => {
    const doc = createDocument();
    const createdFrame = executeCreateShape(doc, {
      type: 'frame',
      name: 'Conteneur',
      width: 400,
      height: 300,
    });

    const frameId = createdFrame.affectedIds[0];
    const layoutResult = executeApplyLayout(createdFrame.doc, {
      frameId,
      direction: 'row',
      gap: 16,
      padding: 24,
      align: 'center',
    });

    expect(layoutResult.success).toBe(true);
    const frame = layoutResult.doc.shapes[0] as FrameShape;
    expect(frame.autoLayout).toBeDefined();
    expect(frame.autoLayout?.direction).toBe('row');
    expect(frame.autoLayout?.gap).toBe(16);
    expect(frame.autoLayout?.padding).toBe(24);
  });

  it('generates modern UI components (button, card, stat)', () => {
    let doc = createDocument();

    // 1. Button
    const btnRes = executeGenerateComponent(doc, {
      template: 'button',
      title: 'Démarrer le projet',
      variant: 'primary',
    });
    expect(btnRes.success).toBe(true);
    doc = btnRes.doc;
    const btn = doc.shapes[0] as FrameShape;
    expect(btn.name).toBe('Bouton - Démarrer le projet');
    expect(btn.autoLayout?.direction).toBe('row');

    // 2. Bento Card
    const cardRes = executeGenerateComponent(doc, {
      template: 'card',
      title: 'Utilisateurs Actifs',
      description: 'Données en temps réel.',
    });
    expect(cardRes.success).toBe(true);
    doc = cardRes.doc;
    expect(doc.shapes).toHaveLength(2);
    const card = doc.shapes[1] as FrameShape;
    expect(card.name).toBe('Card - Utilisateurs Actifs');
    expect(card.children).toHaveLength(2);

    // 3. Stat Block
    const statRes = executeGenerateComponent(doc, {
      template: 'stat',
      title: 'Taux de conversion',
      value: '24.8%',
    });
    expect(statRes.success).toBe(true);
    doc = statRes.doc;
    expect(doc.shapes).toHaveLength(3);
  });

  it('deletes shapes cleanly', () => {
    let doc = createDocument();
    const c1 = executeCreateShape(doc, { type: 'rect' });
    const c2 = executeCreateShape(c1.doc, { type: 'ellipse' });
    expect(c2.doc.shapes).toHaveLength(2);

    const del = executeDeleteShapes(c2.doc, [c1.affectedIds[0]]);
    expect(del.success).toBe(true);
    expect(del.doc.shapes).toHaveLength(1);
    expect(del.doc.shapes[0].type).toBe('ellipse');
  });
});
