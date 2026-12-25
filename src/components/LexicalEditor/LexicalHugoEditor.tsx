import React, { useState, useEffect, useRef, useMemo } from 'react';
import { LexicalComposer } from '@lexical/react/LexicalComposer';
import { RichTextPlugin } from '@lexical/react/LexicalRichTextPlugin';
import { ContentEditable } from '@lexical/react/LexicalContentEditable';
import { HistoryPlugin } from '@lexical/react/LexicalHistoryPlugin';
import { ListPlugin } from '@lexical/react/LexicalListPlugin';
import { LinkPlugin } from '@lexical/react/LexicalLinkPlugin';
import { MarkdownShortcutPlugin } from '@lexical/react/LexicalMarkdownShortcutPlugin';
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext';
import { HeadingNode, QuoteNode } from '@lexical/rich-text';
import { ListNode, ListItemNode } from '@lexical/list';
import { LinkNode } from '@lexical/link';
import { CodeNode } from '@lexical/code';
import { loadHugoMarkdownIntoLexical, exportLexicalToHugoMarkdown } from './shortcodeMarkdownBridge';
import {
  $getRoot,
  $getSelection,
  $isRangeSelection,
  $insertNodes,
  $createTextNode,
  $createParagraphNode,
  LexicalEditor
} from 'lexical';
import { HugoShortcodeNode, $createHugoShortcodeNode } from './HugoShortcodeNode';
import { HUGO_TRANSFORMERS } from './HugoMarkdownTransformers';
import {
  Button,
  Space,
  Modal,
  Input,
  Tooltip,
  Badge,
  Segmented,
  message
} from 'antd';
import {
  CloudUploadOutlined,
  DatabaseOutlined,
  SettingOutlined,
  CodeOutlined,
  RollbackOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  DiffOutlined,
  SaveOutlined,
  FileTextOutlined
} from '@ant-design/icons';

import {
  HugoDataFile,
  HugoFile,
  HugoFrontmatter,
  HugoLayoutFile,
  SiteSchemaBundle
} from '../../types';
import { serializeHugoFile, parseHugoFile, calculateHugoReadingStats } from '../../services/hugoParser';
import { schemaService } from '../../services/schemaService';
import { layoutFileToShortcodeSchema } from '../../services/fileSchemaParser';
import { GitHubService } from '../../services/github';
import { LexicalToolbar } from './LexicalToolbar';
import { LexicalFloatingToolbar } from './LexicalFloatingToolbar';
import { LexicalBlockGutterPlugin } from './LexicalBlockGutterPlugin';
import { LexicalSchemaProvider, LexicalMediaEntry } from './LexicalSchemaContext';
import { ChangesDiffModal } from './ChangesDiffModal';
import { FrontmatterDrawer } from './FrontmatterDrawer';
import { HugoShortcodeModal } from './HugoShortcodeModal';
import { HugoDataInsertModal } from './HugoDataInsertModal';
import { useUserSettings } from '../../context/UserSettingsContext';

interface LexicalHugoEditorProps {
  file: HugoFile;
  initialEditorMode?: 'visual' | 'raw';
  branch: string;
  onSave: (path: string, rawContent: string, commitMsg: string) => Promise<void>;
  onCommit?: (path: string, rawContent: string, commitMsg: string) => Promise<void>;
  onClose: () => void;
  onNavigateDashboard?: () => void;
  availableMedia?: LexicalMediaEntry[];
  onResolveMediaUrl?: (item: LexicalMediaEntry) => Promise<string | null>;
  onResolveMediaPath?: (rawSrc: string, currentFilePath?: string) => Promise<string | null>;
  onOpenMediaLibrary?: () => void;
  githubService?: GitHubService;
  owner?: string;
  repoName?: string;
  onSwitchBranch?: (branch: string) => void;
  schema?: SiteSchemaBundle;
  layoutFiles?: HugoLayoutFile[];
  dataFiles?: HugoDataFile[];
}

// Inner plugin to initialize editor state from markdown string
function InitializeFromMarkdownPlugin({ initialMarkdown }: { initialMarkdown: string }) {
  const [editor] = useLexicalComposerContext();
  const isInitialized = useRef(false);

  useEffect(() => {
    if (!isInitialized.current) {
      editor.update(() => {
        loadHugoMarkdownIntoLexical(initialMarkdown);
      });
      isInitialized.current = true;
    }
  }, [editor, initialMarkdown]);

  return null;
}

// Plugin to monitor editor changes and update parent markdown
function OnChangeMarkdownPlugin({ onChange }: { onChange: (markdown: string) => void }) {
  const [editor] = useLexicalComposerContext();

  useEffect(() => {
    return editor.registerUpdateListener(({ editorState }) => {
      editorState.read(() => {
        onChange(exportLexicalToHugoMarkdown());
      });
    });
  }, [editor, onChange]);

  return null;
}

// Ref holder plugin for programmatic insertions
function EditorRefPlugin({ editorRef }: { editorRef: React.MutableRefObject<LexicalEditor | null> }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    editorRef.current = editor;
  }, [editor, editorRef]);
  return null;
}

export const LexicalHugoEditor: React.FC<LexicalHugoEditorProps> = ({
  file,
  initialEditorMode,
  branch,
  onSave,
  onCommit,
  onClose,
  onNavigateDashboard,
  availableMedia = [],
  onResolveMediaUrl,
  onResolveMediaPath,
  onOpenMediaLibrary,
  githubService,
  owner,
  repoName,
  onSwitchBranch,
  schema,
  layoutFiles = [],
  dataFiles = []
}) => {
  const realShortcodes = useMemo(
    () => layoutFiles.filter((f) => f.kind === 'shortcode').map(layoutFileToShortcodeSchema),
    [layoutFiles]
  );
  const realTemplates = useMemo(
    () =>
      layoutFiles
        .filter((f) => f.kind === 'template')
        .map((f) => ({
          id: f.path,
          name: f.name,
          label: f.schema?.label || f.name,
          path: f.path,
          description: f.schema?.description,
          fields: f.schema?.params || []
        })),
    [layoutFiles]
  );
  const realPartials = useMemo(
    () =>
      layoutFiles
        .filter((f) => f.kind === 'partial')
        .map((f) => ({
          id: f.path,
          name: f.name,
          label: f.schema?.label || f.name,
          path: f.path,
          description: f.schema?.description,
          params: f.schema?.params || []
        })),
    [layoutFiles]
  );
  const pageSchema = useMemo(
    () => (schema ? schemaService.findPageSchemaForPath(schema, file.path) : undefined),
    [schema, file.path]
  );
  const allowedShortcodes = useMemo(() => {
    if (realShortcodes.length > 0) return realShortcodes;
    return undefined;
  }, [realShortcodes]);
  const { settings, isDark } = useUserSettings();
  const [frontmatter, setFrontmatter] = useState<HugoFrontmatter>(file.frontmatter);
  const [markdownBody, setMarkdownBody] = useState<string>(file.content);
  const [rawText, setRawText] = useState<string>(file.raw);
  const [rightPanel, setRightPanel] = useState<'none' | 'frontmatter' | 'changes'>('none');
  const [editorMode, setEditorMode] = useState<'visual' | 'raw'>(() => {
    if (initialEditorMode) return initialEditorMode;
    return settings.editorLayout === 'raw' ? 'raw' : 'visual';
  });
  const [shortcodeModalOpen, setShortcodeModalOpen] = useState<boolean>(false);
  const [dataModalOpen, setDataModalOpen] = useState<boolean>(false);

  // Commit Modal & shared commit message
  const [commitModalOpen, setCommitModalOpen] = useState<boolean>(false);
  const [commitMessage, setCommitMessage] = useState<string>(`Update ${file.name}`);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  useEffect(() => {
    if (initialEditorMode) {
      setEditorMode(initialEditorMode);
    } else {
      setEditorMode(settings.editorLayout === 'raw' ? 'raw' : 'visual');
    }
  }, [settings.editorLayout, initialEditorMode, file.path]);

  const toggleRightPanel = (panel: 'frontmatter' | 'changes') => {
    setRightPanel((prev) => (prev === panel ? 'none' : panel));
  };

  const lexicalEditorRef = useRef<LexicalEditor | null>(null);
  const notionCanvasRef = useRef<HTMLDivElement>(null);

  const isLocallyModified = rawText !== file.raw;

  // Discard local changes and revert to committed file state
  const handleDiscardLocalChanges = () => {
    setFrontmatter(file.frontmatter);
    setMarkdownBody(file.content);
    setRawText(file.raw);
    if (lexicalEditorRef.current) {
      lexicalEditorRef.current.update(() => {
        loadHugoMarkdownIntoLexical(file.content);
      });
    }
  };

  // Restore previous commit version from GitHub
  const handleRestoreCommitVersion = (restoredRaw: string, commitSha: string) => {
    setRawText(restoredRaw);
    try {
      const parsed = parseHugoFile(restoredRaw, file.path, file.sha);
      setFrontmatter(parsed.frontmatter);
      setMarkdownBody(parsed.content);
      if (lexicalEditorRef.current) {
        lexicalEditorRef.current.update(() => {
          loadHugoMarkdownIntoLexical(parsed.content);
        });
      }
      message.success(`Restored to commit ${commitSha.slice(0, 7)}`);
    } catch {
      message.warning('Restored file content, verify formatting.');
    }
  };

  // Synchronize when file changes
  useEffect(() => {
    setFrontmatter(file.frontmatter);
    setMarkdownBody(file.content);
    setRawText(file.raw);
    setCommitMessage(`Update ${file.name}`);
    if (lexicalEditorRef.current) {
      lexicalEditorRef.current.update(() => {
        loadHugoMarkdownIntoLexical(file.content);
      });
    }
  }, [file]);

  // Keep raw text updated whenever frontmatter or markdown body changes in visual/split mode
  const handleMarkdownChange = (newMarkdown: string) => {
    setMarkdownBody(newMarkdown);
    const newRaw = serializeHugoFile(frontmatter, newMarkdown, file.format);
    setRawText(newRaw);
  };

  const handleFrontmatterUpdate = (updatedFm: HugoFrontmatter) => {
    setFrontmatter(updatedFm);
    const newRaw = serializeHugoFile(updatedFm, markdownBody, file.format);
    setRawText(newRaw);
    message.success('Frontmatter updated');
  };

  const handleRawChange = (newRaw: string) => {
    setRawText(newRaw);
    try {
      const parsed = parseHugoFile(newRaw, file.path, file.sha);
      setFrontmatter(parsed.frontmatter);
      setMarkdownBody(parsed.content);
      // Sync to lexical editor if available
      if (lexicalEditorRef.current) {
        lexicalEditorRef.current.update(() => {
          loadHugoMarkdownIntoLexical(parsed.content);
        });
      }
    } catch (e) {
      // Keep going while typing
    }
  };

  const insertSnippetAtCursor = (snippet: string) => {
    if (lexicalEditorRef.current) {
      lexicalEditorRef.current.update(() => {
        const trimmed = snippet.trim();
        // If snippet is a Hugo shortcode, insert as an interactive block
        if (trimmed.startsWith('{{<') || trimmed.startsWith('{{%')) {
          const shortcodeNode = $createHugoShortcodeNode(trimmed);
          const selection = $getSelection();
          if ($isRangeSelection(selection)) {
            $insertNodes([shortcodeNode]);
          } else {
            const root = $getRoot();
            root.append(shortcodeNode);
          }
          // Follow with a blank paragraph for convenient continuous typing
          const p = $createParagraphNode();
          shortcodeNode.insertAfter(p);
        } else {
          const selection = $getSelection();
          if ($isRangeSelection(selection)) {
            const textNode = $createTextNode('\n' + snippet + '\n');
            $insertNodes([textNode]);
          } else {
            const root = $getRoot();
            root.append($createTextNode('\n' + snippet + '\n'));
          }
        }
      });
      message.info('Block inserted');
    } else {
      // In raw mode, append
      handleRawChange(rawText + '\n' + snippet + '\n');
    }
  };

  const handleSwitchEditorMode = (nextMode: 'visual' | 'raw') => {
    if (nextMode === editorMode) return;
    if (nextMode === 'raw') {
      setRawText(serializeHugoFile(frontmatter, markdownBody, file.format));
      setEditorMode('raw');
      return;
    }
    try {
      const parsed = parseHugoFile(rawText, file.path, file.sha);
      setFrontmatter(parsed.frontmatter);
      setMarkdownBody(parsed.content);
      setEditorMode('visual');
      requestAnimationFrame(() => {
        if (lexicalEditorRef.current) {
          lexicalEditorRef.current.update(() => {
            loadHugoMarkdownIntoLexical(parsed.content);
          });
        }
      });
    } catch {
      setEditorMode('visual');
    }
  };

  const handleStage = async () => {
    setIsSaving(true);
    try {
      const finalRaw =
        editorMode === 'raw'
          ? rawText
          : serializeHugoFile(frontmatter, markdownBody, file.format);
      await onSave(file.path, finalRaw, commitMessage.trim() || `Update ${file.name}`);
    } catch (e: any) {
      message.error(`Stage failed: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const executeCommit = async () => {
    const trimmedMessage = commitMessage.trim() || `Update ${file.name}`;
    setIsSaving(true);
    try {
      const finalRaw =
        editorMode === 'raw'
          ? rawText
          : serializeHugoFile(frontmatter, markdownBody, file.format);
      if (onCommit) {
        await onCommit(file.path, finalRaw, trimmedMessage);
      } else {
        await onSave(file.path, finalRaw, trimmedMessage);
      }
      setCommitModalOpen(false);
    } catch (e: any) {
      message.error(`Commit failed: ${e.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const stats = useMemo(() => calculateHugoReadingStats(markdownBody), [markdownBody]);

  const fontClass =
    settings.fontFamily === 'serif'
      ? 'font-serif'
      : settings.fontFamily === 'mono'
      ? 'font-mono'
      : 'font-sans';

  const sizeClass =
    settings.fontSize === 'sm'
      ? 'text-sm'
      : settings.fontSize === 'lg'
      ? 'text-lg'
      : settings.fontSize === 'xl'
      ? 'text-xl'
      : 'text-base';

  const lineClass =
    settings.lineHeight === 'compact'
      ? 'leading-normal'
      : settings.lineHeight === 'relaxed'
      ? 'leading-[1.85]'
      : 'leading-relaxed';

  const widthClass =
    settings.editorWidth === 'narrow'
      ? 'max-w-2xl'
      : settings.editorWidth === 'standard'
      ? 'max-w-3xl'
      : 'max-w-5xl';

  const initialConfig = {
    namespace: 'HugoLexicalEditor',
    theme: {
      paragraph: `mb-3 leading-relaxed ${isDark ? 'text-slate-200' : 'text-slate-800'}`,
      heading: {
        h1: `text-3xl font-extrabold mt-6 mb-3 tracking-tight ${isDark ? 'text-slate-100' : 'text-slate-900'}`,
        h2: `text-2xl font-bold mt-5 mb-2.5 ${isDark ? 'text-slate-100' : 'text-slate-900'}`,
        h3: `text-xl font-semibold mt-4 mb-2 ${isDark ? 'text-slate-200' : 'text-slate-800'}`,
        h4: `text-lg font-semibold mt-3 mb-1.5 ${isDark ? 'text-slate-200' : 'text-slate-800'}`,
        h5: `text-base font-semibold mt-3 mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`,
        h6: `text-sm font-semibold uppercase tracking-wide mt-3 mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`
      },
      list: {
        ul: 'list-disc pl-5 mb-3 space-y-1',
        ol: 'list-decimal pl-5 mb-3 space-y-1',
        listitem: `mb-0.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`,
        nested: {
          listitem: 'list-none'
        }
      },
      link: 'text-blue-600 dark:text-blue-400 underline hover:opacity-80 cursor-pointer',
      code: `block font-mono text-xs p-3.5 my-3 rounded-lg overflow-x-auto border ${
        isDark
          ? 'bg-slate-950 text-slate-100 border-slate-800'
          : 'bg-slate-900 text-slate-100 border-slate-800'
      }`,
      quote: `border-l-4 border-blue-500 pl-3 py-1.5 my-3 italic rounded-r ${isDark ? 'bg-slate-800/50 text-slate-300' : 'bg-slate-50 text-slate-600'}`,
      text: {
        bold: `font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`,
        italic: 'italic',
        underline: 'underline',
        strikethrough: `line-through ${isDark ? 'text-slate-500' : 'text-slate-400'}`,
        code: isDark
          ? 'bg-slate-800 text-pink-400 px-1.5 py-0.5 rounded font-mono text-sm border border-slate-700'
          : 'bg-slate-100 text-pink-600 px-1.5 py-0.5 rounded font-mono text-sm border border-slate-200'
      }
    },
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, CodeNode, HugoShortcodeNode],
    onError: (error: Error) => {
      console.error('Lexical Error:', error);
    }
  };

  return (
    <div className={`flex flex-col h-full min-h-0 select-text transition-colors ${
      isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-100 text-slate-900'
    }`}>
      {/* Sleek Single-Row Document Toolbar (sits cleanly beneath AppHeader) */}
      <div
        className={`h-11 shrink-0 flex items-center justify-between gap-2 px-3 sm:px-4 border-b overflow-x-auto transition-colors ${
          isDark
            ? 'bg-slate-900/95 border-slate-800 text-slate-100'
            : 'bg-white border-slate-200 text-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0 shrink">
          <Button
            type="text"
            size="small"
            icon={<RollbackOutlined />}
            onClick={onClose}
            className={`shrink-0 ${isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600'}`}
          >
            Back
          </Button>
          <span className="text-slate-300 dark:text-slate-700 select-none shrink-0">/</span>
          <span
            title={file.path}
            className={`text-xs font-mono truncate max-w-[160px] sm:max-w-[280px] lg:max-w-[380px] ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {file.path}
          </span>
          {isLocallyModified && (
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0 hidden sm:inline">
              · Unsaved
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Segmented
            size="small"
            value={editorMode}
            onChange={(val) => handleSwitchEditorMode(val as 'visual' | 'raw')}
            options={[
              { label: 'Visual', value: 'visual', icon: <FileTextOutlined /> },
              { label: 'Raw', value: 'raw', icon: <CodeOutlined /> }
            ]}
          />

          {editorMode === 'visual' && settings.editorLayout !== 'classic' && (
            <>
              <Tooltip title="Insert shortcode block">
                <Button
                  size="small"
                  icon={<CodeOutlined />}
                  onClick={() => setShortcodeModalOpen(true)}
                >
                  <span className="hidden lg:inline">Shortcode</span>
                </Button>
              </Tooltip>
              <Tooltip title="Insert Hugo data">
                <Button
                  size="small"
                  icon={<DatabaseOutlined />}
                  onClick={() => setDataModalOpen(true)}
                >
                  <span className="hidden lg:inline">Data</span>
                </Button>
              </Tooltip>
            </>
          )}

          <Tooltip title={isLocallyModified ? 'Uncommitted changes — view diff' : 'View changes & history'}>
            <Badge dot={isLocallyModified} offset={[-2, 2]} color="#eab308">
              <Button
                size="small"
                type={rightPanel === 'changes' ? 'primary' : 'default'}
                ghost={rightPanel === 'changes'}
                icon={
                  <DiffOutlined
                    className={
                      isLocallyModified && rightPanel !== 'changes' ? 'text-amber-500' : ''
                    }
                  />
                }
                onClick={() => toggleRightPanel('changes')}
              >
                <span className="hidden lg:inline">Changes</span>
              </Button>
            </Badge>
          </Tooltip>

          <Tooltip title="Properties (frontmatter)">
            <Button
              size="small"
              type={rightPanel === 'frontmatter' ? 'primary' : 'default'}
              ghost={rightPanel === 'frontmatter'}
              icon={<SettingOutlined />}
              onClick={() => toggleRightPanel('frontmatter')}
            >
              <span className="hidden lg:inline">Properties</span>
            </Button>
          </Tooltip>

          <Tooltip title="Stage changes locally">
            <Button
              size="small"
              icon={<SaveOutlined />}
              loading={isSaving}
              disabled={!isLocallyModified}
              onClick={handleStage}
            >
              <span className="hidden lg:inline">Stage</span>
            </Button>
          </Tooltip>

          <Button
            type="primary"
            size="small"
            icon={<CloudUploadOutlined />}
            onClick={() => setCommitModalOpen(true)}
          >
            Commit
          </Button>
        </div>
      </div>

      {/* Main Work Area */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Main Editor Canvas */}
        <div
          className={`flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden transition-colors ${
            isDark ? 'bg-[#0b101b]' : 'bg-slate-100'
          }`}
        >
          {editorMode === 'raw' ? (
            <div className="flex-1 min-h-0 flex flex-col p-3 sm:p-5">
              <div className="flex-1 min-h-0 flex flex-col rounded-lg overflow-hidden border border-slate-800 bg-slate-950 shadow-xs">
                <div className="flex items-center justify-between text-[11px] px-3 py-1.5 text-slate-400 border-b border-slate-800 shrink-0">
                  <span>Markdown & {file.format.toUpperCase()} frontmatter</span>
                  <span className="font-mono text-slate-500">{branch}</span>
                </div>
                <textarea
                  value={rawText}
                  onChange={(e) => handleRawChange(e.target.value)}
                  className="flex-1 min-h-0 w-full bg-slate-950 text-slate-100 font-mono text-sm p-4 outline-none resize-none leading-relaxed"
                  spellCheck={false}
                />
              </div>
            </div>
          ) : (
            <LexicalSchemaProvider
              layoutFiles={layoutFiles}
              dataFiles={dataFiles}
              availableMedia={availableMedia}
              currentFilePath={file.path}
              onResolveMediaUrl={onResolveMediaUrl}
              onResolveMediaPath={onResolveMediaPath}
            >
              <LexicalComposer initialConfig={initialConfig}>
                {settings.editorLayout === 'classic' ? (
                  <LexicalToolbar
                    onOpenShortcodeModal={() => setShortcodeModalOpen(true)}
                    onOpenDataModal={() => setDataModalOpen(true)}
                    onOpenMediaPicker={() => {
                      if (onOpenMediaLibrary) {
                        onOpenMediaLibrary();
                      } else {
                        setShortcodeModalOpen(true);
                      }
                    }}
                  />
                ) : (
                  <LexicalFloatingToolbar />
                )}

                <div className={`flex-1 min-h-0 overflow-y-auto pb-24 ${
                  settings.editorLayout === 'classic' ? 'p-4 md:p-6' : 'p-3 sm:p-6'
                }`}>
                  {settings.editorLayout === 'classic' ? (
                    /* Classic Full-Width Canvas — min-h-full keeps tall shortcode blocks inside card */
                    <div className={`w-full min-h-full p-4 md:p-6 pb-16 rounded-lg border transition-all ${
                      isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200 shadow-xs'
                    }`}>
                      <RichTextPlugin
                        contentEditable={
                          <ContentEditable
                            className={`outline-none min-h-[400px] ${fontClass} ${sizeClass} ${lineClass} ${
                              isDark ? 'text-slate-200' : 'text-slate-800'
                            }`}
                          />
                        }
                        placeholder={
                          <div className={`${isDark ? 'text-slate-600' : 'text-slate-400'} italic pointer-events-none select-none`}>
                            Write your Hugo markdown content here. Use standard Markdown shortcuts like # for headers, - for lists, &gt; for quotes...
                          </div>
                        }
                        ErrorBoundary={({ children }) => <>{children}</>}
                      />
                      <HistoryPlugin />
                      <ListPlugin />
                      <LinkPlugin />
                      <MarkdownShortcutPlugin transformers={HUGO_TRANSFORMERS} />
                      <InitializeFromMarkdownPlugin initialMarkdown={markdownBody} />
                      <OnChangeMarkdownPlugin onChange={handleMarkdownChange} />
                      <EditorRefPlugin editorRef={lexicalEditorRef} />
                    </div>
                  ) : (
                    /* Clean Notion Document Canvas with dedicated left gutter */
                    <div
                      ref={notionCanvasRef}
                      className={`w-full ${widthClass} mx-auto my-1 md:my-2 pl-12 pr-5 sm:pl-14 sm:pr-10 pt-6 pb-16 md:pt-10 min-h-[calc(100vh-220px)] rounded-xl shadow-xs border transition-all relative ${
                        isDark
                          ? 'bg-[#181d28] border-slate-800 text-slate-100'
                          : 'bg-white border-slate-200/90 text-slate-800'
                      }`}
                    >
                      <LexicalBlockGutterPlugin
                        containerRef={notionCanvasRef}
                        onOpenShortcodeModal={() => setShortcodeModalOpen(true)}
                        onOpenDataModal={() => setDataModalOpen(true)}
                      />

                      {/* Clean Page Title & Minimal Meta Row */}
                      <div className="mb-5 pb-3 border-b border-slate-200/60 dark:border-slate-800/80">
                        <input
                          type="text"
                          value={frontmatter.title || ''}
                          onChange={(e) => handleFrontmatterUpdate({ ...frontmatter, title: e.target.value })}
                          placeholder="Untitled"
                          className={`w-full text-2xl sm:text-3xl font-bold tracking-tight bg-transparent border-none outline-none mb-2 focus:outline-none placeholder:text-slate-300 dark:placeholder:text-slate-600 ${
                            isDark ? 'text-slate-100' : 'text-slate-900'
                          }`}
                        />

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <button
                            type="button"
                            onClick={() => handleFrontmatterUpdate({ ...frontmatter, draft: !frontmatter.draft })}
                            className={`cursor-pointer border-0 bg-transparent p-0 font-medium ${
                              frontmatter.draft
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                            title="Toggle Draft / Published"
                          >
                            {frontmatter.draft ? 'Draft' : 'Published'}
                          </button>

                          {frontmatter.date && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-mono text-[11px]">
                                <ClockCircleOutlined />
                                <span>{String(frontmatter.date).slice(0, 10)}</span>
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Lexical Editable Content Area with Custom Typography */}
                      <div className="focus:outline-none min-h-[350px] min-w-0">
                        <RichTextPlugin
                          contentEditable={
                            <ContentEditable
                              className={`outline-none min-h-[350px] ${fontClass} ${sizeClass} ${lineClass} ${
                                isDark ? 'text-slate-200' : 'text-slate-800'
                              }`}
                            />
                          }
                          placeholder={
                            <div className={`${isDark ? 'text-slate-600' : 'text-slate-400'} italic pointer-events-none select-none`}>
                              Type your Hugo article here or press / or use toolbar shortcuts...
                            </div>
                          }
                          ErrorBoundary={({ children }) => <>{children}</>}
                        />
                        <HistoryPlugin />
                        <ListPlugin />
                        <LinkPlugin />
                        <MarkdownShortcutPlugin transformers={HUGO_TRANSFORMERS} />
                        <InitializeFromMarkdownPlugin initialMarkdown={markdownBody} />
                        <OnChangeMarkdownPlugin onChange={handleMarkdownChange} />
                        <EditorRefPlugin editorRef={lexicalEditorRef} />
                      </div>
                    </div>
                  )}
                </div>
              </LexicalComposer>
            </LexicalSchemaProvider>
          )}
        </div>

        {/* Mutually Exclusive Right Toggleable Side Panel */}
        {rightPanel !== 'none' && (
          <aside
            className={`w-full sm:w-[390px] lg:w-[430px] shrink-0 h-full border-l flex flex-col overflow-hidden ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            {rightPanel === 'frontmatter' ? (
              <FrontmatterDrawer
                variant="panel"
                open
                onClose={() => setRightPanel('none')}
                frontmatter={frontmatter}
                format={file.format}
                onUpdate={handleFrontmatterUpdate}
                availableMedia={availableMedia}
                pageSchema={pageSchema}
                templates={realTemplates}
                partials={realPartials}
              />
            ) : (
              <ChangesDiffModal
                variant="panel"
                open
                onClose={() => setRightPanel('none')}
                file={file}
                currentRaw={rawText}
                initialRaw={file.raw}
                branch={branch}
                githubService={githubService || new GitHubService('demo-token', true)}
                owner={owner || 'hugo-publisher'}
                repo={repoName || 'my-hugo-site'}
                onDiscardLocalChanges={handleDiscardLocalChanges}
                onRestoreCommitVersion={handleRestoreCommitVersion}
                commitMessage={commitMessage}
                onCommitMessageChange={setCommitMessage}
                onCommit={executeCommit}
                isSaving={isSaving}
              />
            )}
          </aside>
        )}
      </div>

      {/* Minimal Editor Footer */}
      {settings.showReadingStats && (
        <footer
          className={`flex flex-wrap items-center justify-between px-4 py-1.5 border-t text-xs transition-colors ${
            isDark
              ? 'bg-slate-900 border-slate-800 text-slate-400'
              : 'bg-white border-slate-200 text-slate-500'
          }`}
        >
          <Space size="middle" className="flex-wrap">
            <span>
              <strong className={isDark ? 'text-slate-200' : 'text-slate-700'}>{stats.words}</strong> words
            </span>
            <span>
              <strong className={isDark ? 'text-slate-200' : 'text-slate-700'}>{stats.readingTimeString}</strong> read
            </span>
          </Space>
          <span className="flex items-center gap-1 text-[11px]">
            <CheckCircleOutlined className="text-emerald-500" />
            <span>{isLocallyModified ? 'Unstaged edits' : 'Up to date'}</span>
          </span>
        </footer>
      )}

      {/* Hugo Shortcode Modal */}
      <HugoShortcodeModal
        open={shortcodeModalOpen}
        onClose={() => setShortcodeModalOpen(false)}
        onInsert={insertSnippetAtCursor}
        availableMedia={availableMedia}
        shortcodes={allowedShortcodes}
      />

      {/* Hugo Data Insert Modal */}
      <HugoDataInsertModal
        open={dataModalOpen}
        dataFiles={dataFiles}
        onClose={() => setDataModalOpen(false)}
        onInsert={insertSnippetAtCursor}
      />

      {/* Commit Modal */}
      <Modal
        title={
          <Space>
            <CloudUploadOutlined className="text-blue-600" />
            <span>Commit Changes</span>
          </Space>
        }
        open={commitModalOpen}
        onCancel={() => setCommitModalOpen(false)}
        onOk={executeCommit}
        okText={isSaving ? 'Saving...' : 'Commit'}
        confirmLoading={isSaving}
        okButtonProps={{ disabled: !commitMessage.trim() }}
      >
        <div className="py-2 space-y-4">
          <p className="text-xs text-slate-500 m-0">
            Add a commit message to commit this file to the active branch or folder. Use Stage to keep edits local without committing.
          </p>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Commit Message
            </label>
            <Input.TextArea
              rows={3}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="E.g. docs(posts): update article copy"
            />
          </div>

          <div
            className={`p-3 rounded border space-y-2 text-xs ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Target File:</span>
              <span className="font-mono truncate">{file.path}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Target Branch:</span>
              <span className="font-mono text-blue-600">{branch}</span>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};
