import { describe, expect, it } from 'vitest';
import { ACTIONS, ActionContext } from '../../src/renderer/src/views/vector/actions';

describe('Vector Studio Actions static registry & matching', () => {
  const mockContext = (customState?: Partial<ActionContext['state']>, customActions?: any): ActionContext => {
    return {
      state: {
        selectedCount: 0,
        selectedTypes: new Set(),
        tool: 'select',
        pageCount: 1,
        canUndo: false,
        canRedo: false,
        activePageId: 'page-1',
        chatOpen: false,
        devMode: false,
        auditOpen: false,
        ...customState,
      },
      actions: {
        setTool: () => {},
        undo: () => {},
        redo: () => {},
        duplicateSelection: () => {},
        selectAll: () => {},
        ...customActions,
      },
      close: () => {},
    };
  };

  it('contains expected groups and ids', () => {
    expect(ACTIONS.length).toBeGreaterThan(45);
    const undoAction = ACTIONS.find((a) => a.id === 'edit.undo');
    expect(undoAction).toBeDefined();
    expect(undoAction!.group).toBe('Édition');
    expect(undoAction!.shortcut).toBe('⌘Z');
  });

  it('exposes the design audit action', () => {
    const audit = ACTIONS.find((a) => a.id === 'view.toggleAudit');
    expect(audit).toBeDefined();
    expect(audit!.keywords).toContain('lint');
  });

  it('runs conditional "when" gates based on editor state', () => {
    const undoAction = ACTIONS.find((a) => a.id === 'edit.undo')!;

    // When cannot undo, isEnabled should be false
    const ctxCannotUndo = mockContext({ canUndo: false });
    expect(undoAction.when!(ctxCannotUndo)).toBe(false);

    // When can undo, isEnabled should be true
    const ctxCanUndo = mockContext({ canUndo: true });
    expect(undoAction.when!(ctxCanUndo)).toBe(true);
  });

  it('enables boolean operations only when 2+ eligible shapes are selected', () => {
    const unionAction = ACTIONS.find((a) => a.id === 'insert.booleanUnion')!;

    // 0 selected -> false
    expect(unionAction.when!(mockContext({ selectedCount: 0, selectedTypes: new Set() }))).toBe(false);

    // 1 rect -> false
    expect(unionAction.when!(mockContext({ selectedCount: 1, selectedTypes: new Set(['rect']) }))).toBe(false);

    // 2 rects -> true
    expect(unionAction.when!(mockContext({ selectedCount: 2, selectedTypes: new Set(['rect']) }))).toBe(true);

    // 2 rects + 1 text -> false (text is not eligible)
    expect(unionAction.when!(mockContext({ selectedCount: 3, selectedTypes: new Set(['rect', 'text']) }))).toBe(false);
  });

  it('filters actions correctly by search query', () => {
    // Matching for 'zoom'
    const q = 'zoom';
    const matches = ACTIONS.filter((action) => {
      const labelLower = action.label.toLowerCase();
      const keywordMatch = action.keywords?.some((k) => k.toLowerCase().includes(q));
      return labelLower.includes(q) || keywordMatch || action.id.toLowerCase().includes(q);
    });

    expect(matches.length).toBeGreaterThanOrEqual(4);
    expect(matches.some((a) => a.id === 'view.zoomIn')).toBe(true);
    expect(matches.some((a) => a.id === 'view.zoomOut')).toBe(true);
  });
});
