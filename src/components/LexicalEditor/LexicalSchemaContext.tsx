import React, { createContext, useContext } from 'react';
import { HugoDataFile, HugoLayoutFile } from '../../types';

export interface LexicalMediaEntry {
  name: string;
  url: string;
  path: string;
  sha?: string;
}

interface LexicalSchemaContextValue {
  layoutFiles: HugoLayoutFile[];
  dataFiles: HugoDataFile[];
  availableMedia: LexicalMediaEntry[];
  currentFilePath?: string;
  onResolveMediaUrl?: (item: LexicalMediaEntry) => Promise<string | null>;
  onResolveMediaPath?: (rawSrc: string, currentFilePath?: string) => Promise<string | null>;
}

const LexicalSchemaContext = createContext<LexicalSchemaContextValue>({
  layoutFiles: [],
  dataFiles: [],
  availableMedia: []
});

export const LexicalSchemaProvider: React.FC<{
  layoutFiles?: HugoLayoutFile[];
  dataFiles?: HugoDataFile[];
  availableMedia?: LexicalMediaEntry[];
  currentFilePath?: string;
  onResolveMediaUrl?: (item: LexicalMediaEntry) => Promise<string | null>;
  onResolveMediaPath?: (rawSrc: string, currentFilePath?: string) => Promise<string | null>;
  children: React.ReactNode;
}> = ({
  layoutFiles = [],
  dataFiles = [],
  availableMedia = [],
  currentFilePath,
  onResolveMediaUrl,
  onResolveMediaPath,
  children
}) => {
  return (
    <LexicalSchemaContext.Provider
      value={{
        layoutFiles,
        dataFiles,
        availableMedia,
        currentFilePath,
        onResolveMediaUrl,
        onResolveMediaPath
      }}
    >
      {children}
    </LexicalSchemaContext.Provider>
  );
};

export function useLexicalSchemas() {
  return useContext(LexicalSchemaContext);
}
