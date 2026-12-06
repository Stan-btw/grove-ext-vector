/**
 * Vector Studio — AI Design Agent Tools (MCP-inspired).
 * Inspired by OpenPencil (@open-pencil/mcp & design agent engine).
 *
 * Provides a structured tool-calling API that AI models (or user macros)
 * can invoke to query, create, transform, and arrange shapes on the live canvas.
 */

import {
  type VectorDocument,
  type VectorShape,
  type FrameShape,
  type RectShape,
  type EllipseShape,
  type TextShape,
  type AutoLayout,
  type ShapeType,
  makeShapeId,
  shapeDefaults,
  updateShapesDeep,
  removeShapesDeep,
} from './types';
import { insertNode, findNodeById } from './sceneGraph';

export interface AiToolResult {
  success: boolean;
  message: string;
  doc: VectorDocument;
  affectedIds: string[];
}

export interface CreateShapeParams {
  type: ShapeType;
  name?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  rx?: number;
  text?: string;
  fontSize?: number;
  autoLayout?: AutoLayout;
  parentId?: string;
}

export interface UpdateShapeParams {
  id: string;
  props: Partial<VectorShape>;
}

export interface ApplyLayoutParams {
  frameId: string;
  direction?: 'row' | 'column';
  gap?: number;
  padding?: number;
  align?: 'start' | 'center' | 'end';
}

export interface ComponentTemplateParams {
  template: 'button' | 'card' | 'navbar' | 'input' | 'badge' | 'stat';
  x?: number;
  y?: number;
  title?: string;
  description?: string;
  value?: string;
  variant?: 'primary' | 'secondary' | 'outline' | 'zinc';
}

/**
 * Creates a shape based on structured AI params.
 */
export function executeCreateShape(doc: VectorDocument, params: CreateShapeParams): AiToolResult {
  const defaults = shapeDefaults();
  const id = makeShapeId();
  const name = params.name || `${params.type.charAt(0).toUpperCase() + params.type.slice(1)}`;

  let newShape: VectorShape;

  switch (params.type) {
    case 'rect':
      newShape = {
        ...defaults,
        id,
        type: 'rect',
        name,
        x: params.x ?? 100,
        y: params.y ?? 100,
        width: params.width ?? 120,
        height: params.height ?? 80,
        rx: params.rx ?? 8,
        fill: params.fill ?? '#18181b',
        stroke: params.stroke ?? '#27272a',
        strokeWidth: params.strokeWidth ?? 1,
      } as RectShape;
      break;

    case 'ellipse':
      newShape = {
        ...defaults,
        id,
        type: 'ellipse',
        name,
        x: params.x ?? 100,
        y: params.y ?? 100,
        width: params.width ?? 80,
        height: params.height ?? 80,
        fill: params.fill ?? '#18181b',
        stroke: params.stroke ?? '#27272a',
        strokeWidth: params.strokeWidth ?? 1,
      } as EllipseShape;
      break;

    case 'text':
      newShape = {
        ...defaults,
        id,
        type: 'text',
        name: params.name || 'Texte',
        x: params.x ?? 100,
        y: params.y ?? 100,
        text: params.text ?? 'Nouveau texte',
        fontSize: params.fontSize ?? 16,
        fontFamily: 'Inter, sans-serif',
        fontWeight: 500,
        fill: params.fill ?? '#f4f4f5',
        stroke: 'none',
      } as TextShape;
      break;

    case 'frame':
    default:
      newShape = {
        ...defaults,
        id,
        type: 'frame',
        name: params.name || 'Frame',
        x: params.x ?? 100,
        y: params.y ?? 100,
        width: params.width ?? 320,
        height: params.height ?? 220,
        rx: params.rx ?? 12,
        fill: params.fill ?? '#18181b',
        stroke: params.stroke ?? '#27272a',
        strokeWidth: params.strokeWidth ?? 1,
        clip: true,
        children: [],
        autoLayout: params.autoLayout,
      } as FrameShape;
      break;
  }

  const updatedShapes = insertNode(doc.shapes, newShape, params.parentId);

  return {
    success: true,
    message: `Forme "${name}" (${params.type}) créée avec succès.`,
    doc: { ...doc, shapes: updatedShapes },
    affectedIds: [id],
  };
}

/**
 * Updates an existing shape properties.
 */
export function executeUpdateShape(doc: VectorDocument, params: UpdateShapeParams): AiToolResult {
  const existing = findNodeById(doc.shapes, params.id);
  if (!existing) {
    return {
      success: false,
      message: `Forme avec l'ID "${params.id}" introuvable.`,
      doc,
      affectedIds: [],
    };
  }

  const updated = updateShapesDeep(doc.shapes, new Set([params.id]), (s) => ({
    ...s,
    ...params.props,
  } as typeof s));

  return {
    success: true,
    message: `Forme "${existing.name}" mise à jour.`,
    doc: { ...doc, shapes: updated },
    affectedIds: [params.id],
  };
}

/**
 * Deletes shapes by IDs.
 */
export function executeDeleteShapes(doc: VectorDocument, ids: string[]): AiToolResult {
  const updated = removeShapesDeep(doc.shapes, new Set(ids));
  return {
    success: true,
    message: `${ids.length} forme(s) supprimée(s).`,
    doc: { ...doc, shapes: updated },
    affectedIds: ids,
  };
}

/**
 * Applies or updates AutoLayout on a Frame.
 */
export function executeApplyLayout(doc: VectorDocument, params: ApplyLayoutParams): AiToolResult {
  const frame = findNodeById(doc.shapes, params.frameId);
  if (!frame || frame.type !== 'frame') {
    return {
      success: false,
      message: `Cadre valide avec l'ID "${params.frameId}" introuvable.`,
      doc,
      affectedIds: [],
    };
  }

  const currentLayout = (frame as FrameShape).autoLayout;
  const newLayout: AutoLayout = {
    direction: params.direction ?? currentLayout?.direction ?? 'column',
    gap: params.gap ?? currentLayout?.gap ?? 12,
    padding: params.padding ?? currentLayout?.padding ?? 16,
    align: params.align ?? currentLayout?.align ?? 'start',
  };

  const updated = updateShapesDeep(doc.shapes, new Set([params.frameId]), (s) => ({
    ...s,
    autoLayout: newLayout,
  }));

  return {
    success: true,
    message: `Auto-layout (${newLayout.direction}, gap ${newLayout.gap}px) appliqué à "${frame.name}".`,
    doc: { ...doc, shapes: updated },
    affectedIds: [params.frameId],
  };
}

/**
 * Generates ready-to-use modern UI component presets following Graphite & Zinc design system.
 */
export function executeGenerateComponent(
  doc: VectorDocument,
  params: ComponentTemplateParams
): AiToolResult {
  const x = params.x ?? 120;
  const y = params.y ?? 120;
  const defaults = shapeDefaults();

  switch (params.template) {
    case 'button': {
      const frameId = makeShapeId();
      const textId = makeShapeId();
      const title = params.title || 'Action Button';
      const isPrimary = params.variant !== 'outline' && params.variant !== 'secondary';

      const buttonShape: FrameShape = {
        ...defaults,
        id: frameId,
        type: 'frame',
        name: `Bouton - ${title}`,
        x,
        y,
        width: 140,
        height: 38,
        rx: 8,
        fill: isPrimary ? '#f4f4f5' : '#27272a',
        stroke: isPrimary ? 'none' : '#3f3f46',
        strokeWidth: 1,
        clip: true,
        autoLayout: {
          direction: 'row',
          gap: 8,
          padding: 12,
          align: 'center',
        },
        children: [
          {
            ...defaults,
            id: textId,
            type: 'text',
            name: 'Label',
            x: 0,
            y: 0,
            text: title,
            fontSize: 13,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 600,
            fill: isPrimary ? '#18181b' : '#f4f4f5',
            stroke: 'none',
          } as TextShape,
        ],
      };

      return {
        success: true,
        message: `Bouton "${title}" généré.`,
        doc: { ...doc, shapes: [...doc.shapes, buttonShape] },
        affectedIds: [frameId],
      };
    }

    case 'card': {
      const cardId = makeShapeId();
      const titleId = makeShapeId();
      const descId = makeShapeId();
      const title = params.title || 'Bento Card';
      const desc = params.description || 'Statistiques de performance et aperçu synthétique en direct.';

      const cardShape: FrameShape = {
        ...defaults,
        id: cardId,
        type: 'frame',
        name: `Card - ${title}`,
        x,
        y,
        width: 320,
        height: 180,
        rx: 14,
        fill: '#18181b',
        stroke: '#27272a',
        strokeWidth: 1,
        shadow: { x: 0, y: 4, blur: 16, color: 'rgba(0,0,0,0.4)' },
        clip: true,
        autoLayout: {
          direction: 'column',
          gap: 12,
          padding: 20,
          align: 'start',
        },
        children: [
          {
            ...defaults,
            id: titleId,
            type: 'text',
            name: 'Titre',
            x: 0,
            y: 0,
            text: title,
            fontSize: 18,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 600,
            fill: '#fafafa',
            stroke: 'none',
          } as TextShape,
          {
            ...defaults,
            id: descId,
            type: 'text',
            name: 'Description',
            x: 0,
            y: 0,
            text: desc,
            fontSize: 13,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 400,
            fill: '#a1a1aa',
            stroke: 'none',
            lineHeight: 1.4,
          } as TextShape,
        ],
      };

      return {
        success: true,
        message: `Carte "${title}" générée.`,
        doc: { ...doc, shapes: [...doc.shapes, cardShape] },
        affectedIds: [cardId],
      };
    }

    case 'stat': {
      const statId = makeShapeId();
      const label = params.title || 'UTILISATEURS ACTIFS';
      const value = params.value || '14 280';

      const statShape: FrameShape = {
        ...defaults,
        id: statId,
        type: 'frame',
        name: `Stat - ${label}`,
        x,
        y,
        width: 240,
        height: 130,
        rx: 12,
        fill: '#18181b',
        stroke: '#27272a',
        strokeWidth: 1,
        clip: true,
        autoLayout: {
          direction: 'column',
          gap: 8,
          padding: 16,
          align: 'start',
        },
        children: [
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Label',
            x: 0,
            y: 0,
            text: label.toUpperCase(),
            fontSize: 11,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 600,
            fill: '#71717a',
            stroke: 'none',
            letterSpacing: 1,
          } as TextShape,
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Valeur',
            x: 0,
            y: 0,
            text: value,
            fontSize: 32,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 700,
            fill: '#ffffff',
            stroke: 'none',
          } as TextShape,
        ],
      };

      return {
        success: true,
        message: `Bloc statistique "${label}" généré.`,
        doc: { ...doc, shapes: [...doc.shapes, statShape] },
        affectedIds: [statId],
      };
    }

    case 'badge': {
      const badgeId = makeShapeId();
      const label = params.title || 'En cours';

      const badgeShape: FrameShape = {
        ...defaults,
        id: badgeId,
        type: 'frame',
        name: `Badge - ${label}`,
        x,
        y,
        width: 80,
        height: 24,
        rx: 12,
        fill: '#27272a',
        stroke: '#3f3f46',
        strokeWidth: 1,
        clip: true,
        autoLayout: {
          direction: 'row',
          gap: 4,
          padding: 8,
          align: 'center',
        },
        children: [
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Texte',
            x: 0,
            y: 0,
            text: label,
            fontSize: 11,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 500,
            fill: '#e4e4e7',
            stroke: 'none',
          } as TextShape,
        ],
      };

      return {
        success: true,
        message: `Badge "${label}" généré.`,
        doc: { ...doc, shapes: [...doc.shapes, badgeShape] },
        affectedIds: [badgeId],
      };
    }

    case 'input': {
      const inputId = makeShapeId();
      const label = params.title || 'Adresse email';
      const placeholder = params.description || 'exemple@grove.dev';

      const inputShape: FrameShape = {
        ...defaults,
        id: inputId,
        type: 'frame',
        name: `Input - ${label}`,
        x,
        y,
        width: 280,
        height: 72,
        rx: 0,
        fill: 'transparent',
        stroke: 'none',
        clip: false,
        autoLayout: {
          direction: 'column',
          gap: 6,
          padding: 0,
          align: 'start',
        },
        children: [
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Label',
            x: 0,
            y: 0,
            text: label,
            fontSize: 12,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 500,
            fill: '#d4d4d8',
            stroke: 'none',
          } as TextShape,
          {
            ...defaults,
            id: makeShapeId(),
            type: 'frame',
            name: 'Field',
            x: 0,
            y: 0,
            width: 280,
            height: 38,
            rx: 6,
            fill: '#18181b',
            stroke: '#27272a',
            strokeWidth: 1,
            clip: true,
            autoLayout: {
              direction: 'row',
              gap: 8,
              padding: 10,
              align: 'center',
            },
            children: [
              {
                ...defaults,
                id: makeShapeId(),
                type: 'text',
                name: 'Placeholder',
                x: 0,
                y: 0,
                text: placeholder,
                fontSize: 13,
                fontFamily: 'Inter, sans-serif',
                fontWeight: 400,
                fill: '#71717a',
                stroke: 'none',
              } as TextShape,
            ],
          } as FrameShape,
        ],
      };

      return {
        success: true,
        message: `Champ "${label}" généré.`,
        doc: { ...doc, shapes: [...doc.shapes, inputShape] },
        affectedIds: [inputId],
      };
    }

    case 'navbar': {
      const navId = makeShapeId();
      const brand = params.title || 'GROVE';

      const navShape: FrameShape = {
        ...defaults,
        id: navId,
        type: 'frame',
        name: 'Navigation Bar',
        x,
        y,
        width: 800,
        height: 60,
        rx: 12,
        fill: '#18181b',
        stroke: '#27272a',
        strokeWidth: 1,
        clip: true,
        autoLayout: {
          direction: 'row',
          gap: 24,
          padding: 20,
          align: 'center',
        },
        children: [
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Logo',
            x: 0,
            y: 0,
            text: brand,
            fontSize: 16,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 700,
            fill: '#ffffff',
            stroke: 'none',
          } as TextShape,
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Lien 1',
            x: 0,
            y: 0,
            text: 'Fonctionnalités',
            fontSize: 13,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 400,
            fill: '#a1a1aa',
            stroke: 'none',
          } as TextShape,
          {
            ...defaults,
            id: makeShapeId(),
            type: 'text',
            name: 'Lien 2',
            x: 0,
            y: 0,
            text: 'Documentation',
            fontSize: 13,
            fontFamily: 'Inter, sans-serif',
            fontWeight: 400,
            fill: '#a1a1aa',
            stroke: 'none',
          } as TextShape,
        ],
      };

      return {
        success: true,
        message: `Barre de navigation générée.`,
        doc: { ...doc, shapes: [...doc.shapes, navShape] },
        affectedIds: [navId],
      };
    }

    default:
      return {
        success: false,
        message: `Modèle inconnu.`,
        doc,
        affectedIds: [],
      };
  }
}
