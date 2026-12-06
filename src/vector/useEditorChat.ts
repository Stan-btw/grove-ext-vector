import { useCallback } from 'react';
import { documentToSvg, parseSvgCode, shapesToFragment } from './svg';
import { cloneShape, collectShapesDeep, type VectorShape } from './types';
import type { EditorStateReturned } from './useEditorState';

interface UseEditorChatProps {
  state: EditorStateReturned;
}

export function useEditorChat({ state }: UseEditorChatProps) {
  const {
    docRef,
    fileRef,
    activePageIdRef,
    selectedRef,
    history,
    setDoc,
    setSelectedIds,
  } = state;

  /** System context rebuilt at each send, so the agent sees the live canvas. */
  const buildAgentContext = useCallback(() => {
    const d = docRef.current;
    const f = fileRef.current;
    const pageName =
      f.pages.find((p) => p.id === activePageIdRef.current)?.name ?? 'Page 1';
    const svg = documentToSvg(d, undefined, true);
    const truncated = svg.length > 8000 ? `${svg.slice(0, 8000)}\n<!-- … tronqué -->` : svg;
    const selected = collectShapesDeep(d.shapes, new Set(selectedRef.current));
    const selectionInfo = selected.length
      ? `Sélection actuelle (${selected.length}) :\n\`\`\`svg\n${shapesToFragment(selected, true, d.shapes)}\n\`\`\``
      : 'Sélection actuelle : aucune.';
    return `Tu es l'assistant design intégré à Grove Vector Studio, un éditeur vectoriel.
Tu vois le document de l'utilisateur et tu peux dessiner dedans.

Fichier « ${f.name} », page « ${pageName} » (${d.width}×${d.height}, fond ${d.background}) :
\`\`\`svg
${truncated}
\`\`\`
${selectionInfo}

Pour créer ou modifier des formes, réponds avec un bloc \`\`\`svg :
- chaque élément du document porte un attribut id ; pour MODIFIER un élément existant, renvoie l'élément complet avec le MÊME id (il sera remplacé sur place, même position dans la pile) ;
- un élément sans id (ou avec un id inconnu) sera AJOUTÉ au-dessus ;
- un document <svg width=… height=…> complet pourra REMPLACER la page entière.
Éléments supportés : <rect>, <ellipse>, <circle>, <line>, <path>, <text> (pas de gradients ni filtres). Attributs : fill, stroke, stroke-width, opacity, rx, data-name.
Commandes locales : /audit, /lint, /fix, /analyse, /colors, /typography, /spacing, /clusters, /overlaps, /tokens, /jsx, /tree, /card, /button, /stat, /navbar, /input, /badge.
Outils structurés disponibles : get_selection, get_node, get_page_tree, find_nodes, query_nodes, get_bounds, list_components, update_node, set_fill, set_stroke, set_text, set_text_properties, set_radius, set_layout, set_effects, delete_nodes, reparent_node, group_nodes, ungroup_nodes, clone_nodes, convert_to_components, create_instance, detach_instance, arrange_nodes, boolean_operation, export_svg, get_jsx, lint, lint_fix, analyze_colors, analyze_typography, analyze_spacing, analyze_clusters, analyze_overlaps, export_design_tokens.
L'utilisateur applique tes blocs via un bouton — n'ajoute un bloc que si une modification est demandée.
Réponds en français, brièvement.`;
  }, [docRef, fileRef, activePageIdRef, selectedRef]);

  /** Apply an agent ```svg block. Returns an error message or null. */
  const applyAgentSvg = useCallback(
    (code: string, mode: 'add' | 'replace'): string | null => {
      const parsed = parseSvgCode(code);
      if (parsed.errors.length) return parsed.errors.join(' ');
      if (parsed.shapes.length === 0) return 'Aucune forme reconnue dans ce bloc.';
      history.push(docRef.current);
      if (mode === 'replace') {
        setDoc((d) => ({
          ...d,
          width: parsed.width ?? d.width,
          height: parsed.height ?? d.height,
          background: parsed.background ?? d.background,
          shapes: parsed.shapes,
        }));
        setSelectedIds([]);
      } else {
        // Smart merge: an element whose id matches an existing shape replaces
        // it in place (same z-order); everything else is appended on top.
        const shapes = [...docRef.current.shapes];
        const appended: VectorShape[] = [];
        const affected: string[] = [];
        for (const shape of parsed.shapes) {
          const index = shapes.findIndex((s) => s.id === shape.id);
          if (index >= 0) {
            // Keep the existing name when the block had no data-name (the
            // parser falls back to the id attribute in that case).
            shapes[index] = shape.name === shape.id ? { ...shape, name: shapes[index].name } : shape;
            affected.push(shape.id);
          } else {
            const clone = cloneShape(shape);
            appended.push(clone);
            affected.push(clone.id);
          }
        }
        setDoc((d) => ({ ...d, shapes: [...shapes, ...appended] }));
        setSelectedIds(affected);
      }
      return null;
    },
    [history, docRef, setDoc, setSelectedIds]
  );

  return {
    buildAgentContext,
    applyAgentSvg,
  };
}

export type EditorChatReturned = ReturnType<typeof useEditorChat>;
