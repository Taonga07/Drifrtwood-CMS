import React, { useMemo } from 'react';
import {
  HugoDataFile,
  HugoFile,
  HugoLayoutFile,
  HugoMediaItem,
  SidebarItemConfig,
  SiteSchemaBundle,
  TemplateSchema
} from '../../types';
import {
  RawFileEntry,
  filterDataForSidebarItem,
  filterMediaForSidebarItem,
  filterPagesForSidebarItem,
  filterRawFilesForSidebarItem,
  getEffectiveSidebarItems,
  renderSidebarIcon
} from '../../utils/sidebarConfig';
import { buildHugoConfigDataFile, isHugoConfigPath } from '../../services/hugoConfigSchema';
import { UnifiedItemFinder } from '../Finder/UnifiedItemFinder';
import { HugoDataEditor } from '../DataManager/HugoDataEditor';
import { HugoConfigEditor } from '../HugoConfigEditor/HugoConfigEditor';
import { RawFilesView } from '../RawFiles/RawFilesView';
import { SchemaEditor, SchemaEditorTab } from '../Schemas/SchemaEditor';

export type WorkspaceTab = 'pages' | 'media' | 'data' | 'raw' | 'config' | 'schemas';

interface WorkspaceViewProps {
  workspaceTab: WorkspaceTab;
  activeSidebarItemId?: string | null;
  onTabChange: (tab: WorkspaceTab) => void;
  onSelectSidebarItem?: (item: SidebarItemConfig) => void;
  schemaInitialTab?: SchemaEditorTab;
  onOpenSchemaTab: (tab: SchemaEditorTab) => void;
  files: HugoFile[];
  mediaItems: HugoMediaItem[];
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  rawFiles: RawFileEntry[];
  editingDataFile: HugoDataFile | null;
  dataEditorInitialMode?: 'visual' | 'raw';
  onSetEditingDataFile: (file: HugoDataFile | null, mode?: 'visual' | 'raw') => void;
  configRaw: string;
  configPath: string;
  currentBranch: string;
  repoName?: string;
  storageMode: 'local' | 'local_folder' | 'github';
  isDark: boolean;
  loading: boolean;
  siteSchema: SiteSchemaBundle;
  onSelectFile: (file: HugoFile, mode?: 'visual' | 'raw') => void;
  onCreateFile: (
    path: string,
    archetype?: string,
    initialTitle?: string,
    templateSchema?: TemplateSchema
  ) => Promise<void>;
  onDeleteFile: (file: HugoFile) => Promise<void>;
  onDuplicateFile: (file: HugoFile) => Promise<void>;
  onMediaUpload: (filename: string, base64: string, commitMsg: string) => Promise<void>;
  onDeleteMedia: (item: HugoMediaItem) => Promise<void>;
  onResolveMediaUrl?: (item: HugoMediaItem) => Promise<string | null>;
  onSaveDataFile: (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy?: boolean,
    sha?: string
  ) => Promise<void>;
  onDeleteDataFile: (filePath: string, sha: string, commitMsg: string) => Promise<void>;
  onCreateDataFile: (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy?: boolean
  ) => Promise<void>;
  onCreateFolder: (folderPath: string) => Promise<void>;
  onSaveConfig: (path: string, content: string, msg: string) => Promise<void>;
  onConfigSchemaChange: (next: SiteSchemaBundle) => void;
  onResetConfigSchema: () => void;
  onSaveLayoutFile: (filePath: string, rawContent: string, commitMsg: string) => Promise<void>;
  onDeleteLayoutFile?: (filePath: string) => Promise<void>;
  onSaveRawEntry: (entry: RawFileEntry, nextRaw: string, commitMsg: string) => Promise<void>;
  onDeleteRawEntry?: (entry: RawFileEntry) => Promise<void>;
  onCreateRawEntry: (filePath: string, initialRaw: string) => Promise<void>;
  onRenameEntry?: (
    oldPath: string,
    newPath: string,
    kind: 'page' | 'media' | 'data' | 'layout' | 'config' | 'content'
  ) => Promise<void>;
  onRenameFolder?: (oldPrefix: string, newPrefix: string) => Promise<void>;
  onDeleteFolder?: (folderPrefix: string) => Promise<void>;
  onRefresh: () => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({
  workspaceTab,
  activeSidebarItemId,
  onTabChange,
  onSelectSidebarItem,
  schemaInitialTab,
  onOpenSchemaTab,
  files,
  mediaItems,
  dataFiles,
  layoutFiles,
  rawFiles,
  editingDataFile,
  dataEditorInitialMode,
  onSetEditingDataFile,
  configRaw,
  configPath,
  currentBranch,
  repoName,
  storageMode,
  isDark,
  loading,
  siteSchema,
  onSelectFile,
  onCreateFile,
  onDeleteFile,
  onDuplicateFile,
  onMediaUpload,
  onDeleteMedia,
  onResolveMediaUrl,
  onSaveDataFile,
  onDeleteDataFile,
  onCreateDataFile,
  onCreateFolder,
  onSaveConfig,
  onConfigSchemaChange,
  onResetConfigSchema,
  onSaveLayoutFile,
  onDeleteLayoutFile,
  onSaveRawEntry,
  onDeleteRawEntry,
  onCreateRawEntry,
  onRenameEntry,
  onRenameFolder,
  onDeleteFolder,
  onRefresh
}) => {
  const sidebarItems = getEffectiveSidebarItems(siteSchema.config);
  const activeItem =
    sidebarItems.find((item) => item.id === activeSidebarItemId) ||
    sidebarItems.find((item) => item.visible !== false && item.kind === workspaceTab) ||
    null;

  // Include Hugo config as a recognized data file in data manager
  const dataFilesWithConfig = useMemo(() => {
    const cfgPath = configPath || siteSchema.config.configPath || 'hugo.toml';
    if (dataFiles.some((d) => d.path.toLowerCase() === cfgPath.toLowerCase())) return dataFiles;
    return [buildHugoConfigDataFile(cfgPath, configRaw), ...dataFiles];
  }, [dataFiles, configPath, configRaw, siteSchema.config.configPath]);

  const handleSaveDataOrConfig = async (
    filePath: string,
    rawContent: string,
    commitMsg: string,
    triggerDeploy?: boolean,
    sha?: string
  ) => {
    if (isHugoConfigPath(filePath, configPath)) {
      await onSaveConfig(filePath, rawContent, commitMsg);
      return;
    }
    await onSaveDataFile(filePath, rawContent, commitMsg, triggerDeploy, sha);
  };

  const isContentTab =
    workspaceTab === 'pages' ||
    workspaceTab === 'media' ||
    workspaceTab === 'data' ||
    workspaceTab === 'raw';

  if (isContentTab && activeItem) {
    if (activeItem.kind === 'raw') {
      const filteredRaw = filterRawFilesForSidebarItem(rawFiles, activeItem);
      return (
        <RawFilesView
          entries={filteredRaw}
          allEntries={rawFiles}
          title={activeItem.label}
          basePath={activeItem.pathPrefix}
          icon={renderSidebarIcon(activeItem.icon)}
          isDark={isDark}
          onSaveEntry={onSaveRawEntry}
          onCreateEntry={onCreateRawEntry}
          onRenameEntry={onRenameEntry}
          onDeleteEntry={onDeleteRawEntry}
          onRenameFolder={onRenameFolder}
          onDeleteFolder={onDeleteFolder}
          onRefresh={onRefresh}
        />
      );
    }

    if (activeItem.kind === 'data') {
      const filteredData = filterDataForSidebarItem(dataFilesWithConfig, activeItem);
      return (
        <HugoDataEditor
          dataFiles={filteredData}
          activeBranch={currentBranch}
          siteSchema={siteSchema}
          initialSelectedPath={editingDataFile?.path}
          initialTab={dataEditorInitialMode}
          titleOverride={activeItem.label}
          dataDirOverride={activeItem.pathPrefix || siteSchema.config.dataPath}
          onSchemaChange={onConfigSchemaChange}
          onOpenDataSchemas={() => onOpenSchemaTab('data')}
          onSaveDataFile={handleSaveDataOrConfig}
          onDeleteDataFile={onDeleteDataFile}
          onCreateDataFile={onCreateDataFile}
          onRefresh={onRefresh}
          isLoading={loading}
        />
      );
    }

    const filteredFiles =
      activeItem.kind === 'pages' ? filterPagesForSidebarItem(files, activeItem) : files;
    const filteredMedia =
      activeItem.kind === 'media' ? filterMediaForSidebarItem(mediaItems, activeItem) : mediaItems;

    return (
      <UnifiedItemFinder
        scope={activeItem.kind}
        files={filteredFiles}
        allFiles={files}
        mediaItems={filteredMedia}
        allMediaItems={mediaItems}
        dataFiles={dataFilesWithConfig}
        allDataFiles={dataFilesWithConfig}
        layoutFiles={layoutFiles}
        configRaw={configRaw}
        configPath={configPath}
        activeSidebarItem={activeItem}
        currentBranch={currentBranch}
        repoName={repoName}
        isDark={isDark}
        schema={siteSchema}
        titleOverride={activeItem.label}
        pathPrefixOverride={activeItem.pathPrefix}
        iconOverride={renderSidebarIcon(activeItem.icon)}
        onSelectFile={onSelectFile}
        onCreateFile={onCreateFile}
        onDeleteFile={onDeleteFile}
        onDuplicateFile={onDuplicateFile}
        onMediaUpload={onMediaUpload}
        onDeleteMedia={onDeleteMedia}
        onResolveMediaUrl={onResolveMediaUrl}
        onSaveDataFile={handleSaveDataOrConfig}
        onDeleteDataFile={onDeleteDataFile}
        onSaveLayoutFile={onSaveLayoutFile}
        onDeleteLayoutFile={onDeleteLayoutFile}
        onSaveConfig={onSaveConfig}
        onCreateFolder={onCreateFolder}
        onRenameEntry={onRenameEntry}
        onRenameFolder={onRenameFolder}
        onDeleteFolder={onDeleteFolder}
        onRefresh={onRefresh}
        onSelectDataFile={(df, mode) => {
          onSetEditingDataFile(df, mode);
          const firstData = sidebarItems.find((item) => item.visible !== false && item.kind === 'data');
          if (firstData && onSelectSidebarItem) onSelectSidebarItem(firstData);
          else onTabChange('data');
        }}
      />
    );
  }

  if (workspaceTab === 'config') {
    return (
      <HugoConfigEditor
        configRaw={configRaw}
        configPath={configPath}
        branch={currentBranch}
        storageMode={storageMode}
        onSaveConfig={onSaveConfig}
      />
    );
  }

  return (
    <SchemaEditor
      schema={siteSchema}
      layoutFiles={layoutFiles}
      dataFiles={dataFiles}
      files={files}
      mediaItems={mediaItems}
      rawFiles={rawFiles}
      configRaw={configRaw}
      configPath={configPath}
      initialTab={schemaInitialTab}
      isDark={isDark}
      onConfigSchemaChange={onConfigSchemaChange}
      onResetConfigSchema={onResetConfigSchema}
      onSaveLayoutFile={onSaveLayoutFile}
      onSaveDataFile={handleSaveDataOrConfig}
    />
  );
};
