import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import type { EditorStateReturned } from './useEditorState';
import type { EditorActionsReturned } from './useEditorActions';

interface UseEditorShortcutsProps {
  state: EditorStateReturned;
  actions: EditorActionsReturned;
  interaction: any;
}

export function useEditorShortcuts({ state, actions, interaction }: UseEditorShortcutsProps) {
  useKeyboardShortcuts({
    setTool: state.setTool,
    setSpaceDown: state.setSpaceDown,
    undo: state.history.undo,
    redo: state.history.redo,
    duplicateSelection: actions.duplicateSelection,
    deleteSelection: () => {
      if (state.editingPathId && state.selectedNodeIndex !== null) {
        actions.deletePathNode();
      } else {
        actions.deleteSelection();
      }
    },
    selectAll: actions.selectAll,
    deselect: () => {
      if (interaction) interaction.cancelPen();
      actions.exitPathEdit();
      actions.deselect();
    },
    finishPen: interaction ? interaction.finishPen : () => {},
    addAutoLayout: actions.addAutoLayout,
    copySelection: actions.copySelection,
    cutSelection: actions.cutSelection,
    pasteClipboard: actions.pasteClipboard,
    groupSelection: actions.groupSelection,
    ungroupSelection: actions.ungroupSelection,
    createComponent: actions.createComponent,
    detachInstance: actions.detachInstance,
    flipSelection: actions.flipSelection,
    lockSelection: actions.lockSelection,
    hideSelection: actions.hideSelection,
    nudgeSelection: actions.nudgeSelection,
    reorderSelection: actions.reorderSelection,
    zoomBy: (factor) => actions.zoomBy(factor),
    fitView: actions.fitView,
    zoomTo100: actions.zoomTo100,
    zoomToSelection: actions.zoomToSelection,
  });
}
