import React, { createContext, useContext } from 'react';
import type { VectorFile } from './persistence';
import type { EditorStateReturned } from './useEditorState';
import type { EditorActionsReturned } from './useEditorActions';
import type { EditorPersistenceReturned } from './useEditorPersistence';
import type { EditorChatReturned } from './useEditorChat';

export type EditorState = EditorStateReturned;
export type EditorActions = EditorActionsReturned &
  EditorPersistenceReturned &
  EditorChatReturned & {
    updateFile: (updater: (f: VectorFile) => VectorFile) => void;
  };

export interface EditorContextValue {
  state: EditorState;
  actions: EditorActions;
}

export const EditorContext = createContext<EditorContextValue | null>(null);

export const useEditor = () => {
  const ctx = useContext(EditorContext);
  if (!ctx) {
    throw new Error('useEditor must be inside <EditorContext.Provider>');
  }
  return ctx;
};

interface EditorProviderProps {
  value: EditorContextValue;
  children: React.ReactNode;
}

export function EditorProvider({ value, children }: EditorProviderProps) {
  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}
