import React, { useState, useEffect } from 'react';
import {
  Modal,
  Tabs,
  Radio,
  Switch,
  Button,
  Tooltip,
  Input,
  Popconfirm,
  App
} from 'antd';
import {
  BgColorsOutlined,
  FontSizeOutlined,
  SunOutlined,
  MoonOutlined,
  DesktopOutlined,
  CheckOutlined,
  UndoOutlined,
  UserOutlined,
  SettingOutlined,
  SaveOutlined,
  KeyOutlined,
  DisconnectOutlined
} from '@ant-design/icons';
import { useUserSettings } from '../../context/UserSettingsContext';
import {
  GitHubRepo,
  GitHubBranch,
  GitHubUser,
  EditorFontFamily,
  EditorFontSize,
  EditorLineHeight,
  ShortcodeBlockStyle,
  EditorWidth
} from '../../types';
import {
  DeviceCredentials,
  deviceCredentialsService
} from '../../services/deviceCredentialsService';
import { GitHubService } from '../../services/github';

export interface UserSettingsModalProps {
  open: boolean;
  onClose: () => void;
  defaultTab?: string;
  selectedRepo?: GitHubRepo | null;
  selectedBranch?: string;
  repos?: GitHubRepo[];
  branches?: GitHubBranch[];
  onSelectRepo?: (repoFullName: string) => void;
  onSelectBranch?: (branchName: string) => void;
  loadingRepo?: boolean;
  currentUser?: GitHubUser | null;
  deviceCredentials?: DeviceCredentials | null;
  onCredentialsUpdated?: (creds: DeviceCredentials | null) => void;
  onOpenLinkAccounts?: () => void;
  onLogout?: () => Promise<void>;
  configRaw?: string;
  configPath?: string;
  onSaveConfig?: (path: string, content: string, message: string) => Promise<void>;
}

const ACCENT_COLORS = [
  { key: 'blue', color: '#2563eb', label: 'Blue' },
  { key: 'indigo', color: '#4f46e5', label: 'Indigo' },
  { key: 'emerald', color: '#059669', label: 'Emerald' },
  { key: 'amber', color: '#d97706', label: 'Amber' },
  { key: 'purple', color: '#7c3aed', label: 'Purple' },
  { key: 'rose', color: '#e11d48', label: 'Rose' }
];

export const UserSettingsModal: React.FC<UserSettingsModalProps> = ({
  open,
  onClose,
  defaultTab = 'credentials',
  deviceCredentials,
  onCredentialsUpdated,
  onLogout,
  configRaw = ''
}) => {
  const {
    settings,
    updateSettings,
    resetSettings,
    applyNotionPreset,
    applyClassicPreset,
    applyRawPreset
  } = useUserSettings();

  const { message } = App.useApp();
  const [activeTab, setActiveTab] = useState<string>(
    defaultTab === 'repo' || defaultTab === 'config' || defaultTab === 'preview'
      ? 'credentials'
      : defaultTab
  );

  const [apiKeyInput, setApiKeyInput] = useState('');
  const [authorNameInput, setAuthorNameInput] = useState('');
  const [authorEmailInput, setAuthorEmailInput] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);

  useEffect(() => {
    if (open) {
      if (defaultTab && defaultTab !== 'repo' && defaultTab !== 'config' && defaultTab !== 'preview') {
        setActiveTab(defaultTab);
      } else {
        setActiveTab('credentials');
      }
      const hasRealToken = Boolean(deviceCredentials?.githubToken && !deviceCredentials?.isDemo);
      setApiKeyInput(hasRealToken ? deviceCredentials?.githubToken || '' : '');
      setAuthorNameInput(
        deviceCredentials?.commitAuthorName ||
          deviceCredentials?.githubUser?.name ||
          deviceCredentials?.githubUser?.login ||
          ''
      );
      setAuthorEmailInput(
        deviceCredentials?.commitAuthorEmail || deviceCredentials?.githubUser?.email || ''
      );
    }
  }, [open, defaultTab, configRaw, deviceCredentials]);

  const handleSaveCredentials = async () => {
    const cleanToken = apiKeyInput.trim();
    const cleanName = authorNameInput.trim();
    const cleanEmail = authorEmailInput.trim();

    if (!cleanToken && !cleanName) {
      message.warning('Enter a commit name, a GitHub API key, or both.');
      return;
    }

    setSavingCreds(true);
    try {
      let resolvedUser =
        cleanToken && deviceCredentials?.githubToken === cleanToken && !deviceCredentials?.isDemo
          ? deviceCredentials?.githubUser
          : undefined;

      if (cleanToken && !resolvedUser) {
        const gh = new GitHubService(cleanToken, false, {
          name: cleanName,
          email: cleanEmail
        });
        resolvedUser = await gh.getUser();
      }

      const isNewToken =
        Boolean(cleanToken) &&
        (deviceCredentials?.githubToken !== cleanToken || Boolean(deviceCredentials?.isDemo));

      const finalName = isNewToken
        ? resolvedUser?.name || resolvedUser?.login || cleanName
        : cleanName || resolvedUser?.name || resolvedUser?.login || '';
      const finalEmail = isNewToken
        ? resolvedUser?.email || cleanEmail
        : cleanEmail || resolvedUser?.email || '';

      setAuthorNameInput(finalName);
      setAuthorEmailInput(finalEmail);

      const updated = await deviceCredentialsService.saveCredentials({
        githubToken: cleanToken || undefined,
        githubAuthMethod: cleanToken ? 'github_pat' : 'none',
        githubUser: cleanToken ? resolvedUser : undefined,
        commitAuthorName: finalName,
        commitAuthorEmail: finalEmail,
        isDemo: false,
        savedAt: new Date().toISOString()
      });
      onCredentialsUpdated?.(updated);
      message.success(
        isNewToken && resolvedUser
          ? `Connected @${resolvedUser.login}`
          : 'Saved settings'
      );
    } catch (err: any) {
      message.error(err.message || 'Could not verify GitHub API key.');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleUnlinkGithub = async () => {
    const next = await deviceCredentialsService.unlinkGithub();
    setApiKeyInput('');
    onCredentialsUpdated?.(next);
    message.info('Removed GitHub API key');
  };

  const handleLogoutClick = async () => {
    if (onLogout) await onLogout();
    onClose();
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2 text-sm font-semibold">
          <SettingOutlined className="text-blue-500" />
          <span>Settings</span>
        </div>
      }
      open={open}
      onCancel={onClose}
      footer={
        <div className="flex items-center justify-between">
          <Button size="small" type="text" icon={<UndoOutlined />} onClick={resetSettings}>
            Reset
          </Button>
          <Button size="small" type="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      }
      width={520}
      styles={{ body: { paddingTop: 4, paddingBottom: 4 } }}
    >
      <Tabs
        size="small"
        activeKey={activeTab}
        onChange={setActiveTab}
        items={[
          {
            key: 'credentials',
            label: (
              <span className="flex items-center gap-1.5 text-xs">
                <UserOutlined />
                <span>Profile</span>
              </span>
            ),
            children: (
              <div className="space-y-3 pb-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Name
                    </label>
                    <Input
                      size="small"
                      prefix={<UserOutlined className="text-slate-400" />}
                      value={authorNameInput}
                      onChange={(e) => setAuthorNameInput(e.target.value)}
                      placeholder="Jane Doe"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Email
                    </label>
                    <Input
                      size="small"
                      value={authorEmailInput}
                      onChange={(e) => setAuthorEmailInput(e.target.value)}
                      placeholder="jane@example.com"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    GitHub API Key
                  </label>
                  <Input.Password
                    size="small"
                    prefix={<KeyOutlined className="text-slate-400" />}
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="ghp_... or github_pat_..."
                    className="font-mono"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1">
                    <Popconfirm
                      title="Clear site data?"
                      onConfirm={handleLogoutClick}
                      okText="Clear"
                      okButtonProps={{ danger: true }}
                    >
                      <Button danger size="small" type="text" icon={<DisconnectOutlined />}>
                        Clear data
                      </Button>
                    </Popconfirm>
                    {deviceCredentials?.githubToken && !deviceCredentials?.isDemo && (
                      <Button danger size="small" type="text" onClick={handleUnlinkGithub}>
                        Remove key
                      </Button>
                    )}
                  </div>
                  <Button
                    type="primary"
                    size="small"
                    icon={<SaveOutlined />}
                    loading={savingCreds}
                    onClick={handleSaveCredentials}
                  >
                    Save
                  </Button>
                </div>
              </div>
            )
          },
          {
            key: 'editor',
            label: (
              <span className="flex items-center gap-1.5 text-xs">
                <FontSizeOutlined />
                <span>Editor</span>
              </span>
            ),
            children: (
              <div className="space-y-3 pb-1">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={applyNotionPreset}
                    className={`px-3 py-2 rounded-md border text-left cursor-pointer transition-colors bg-transparent ${
                      settings.editorLayout === 'notion'
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">Notion</div>
                    <div className="text-[11px] text-slate-500">Centered</div>
                  </button>
                  <button
                    type="button"
                    onClick={applyClassicPreset}
                    className={`px-3 py-2 rounded-md border text-left cursor-pointer transition-colors bg-transparent ${
                      settings.editorLayout === 'classic'
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">Classic</div>
                    <div className="text-[11px] text-slate-500">Full width</div>
                  </button>
                  <button
                    type="button"
                    onClick={applyRawPreset}
                    className={`px-3 py-2 rounded-md border text-left cursor-pointer transition-colors bg-transparent ${
                      settings.editorLayout === 'raw'
                        ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold">Raw</div>
                    <div className="text-[11px] text-slate-500">Markdown</div>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Width
                    </label>
                    <Radio.Group
                      value={settings.editorWidth}
                      onChange={(e) => updateSettings({ editorWidth: e.target.value as EditorWidth })}
                      buttonStyle="solid"
                      size="small"
                      className="w-full grid grid-cols-3 text-center"
                    >
                      <Radio.Button value="narrow">Narrow</Radio.Button>
                      <Radio.Button value="standard">Std</Radio.Button>
                      <Radio.Button value="full">Full</Radio.Button>
                    </Radio.Group>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Font
                    </label>
                    <Radio.Group
                      value={settings.fontFamily}
                      onChange={(e) => updateSettings({ fontFamily: e.target.value as EditorFontFamily })}
                      buttonStyle="solid"
                      size="small"
                      className="w-full grid grid-cols-3 text-center"
                    >
                      <Radio.Button value="sans">Sans</Radio.Button>
                      <Radio.Button value="serif">Serif</Radio.Button>
                      <Radio.Button value="mono">Mono</Radio.Button>
                    </Radio.Group>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Size
                    </label>
                    <Radio.Group
                      value={settings.fontSize}
                      onChange={(e) => updateSettings({ fontSize: e.target.value as EditorFontSize })}
                      buttonStyle="solid"
                      size="small"
                      className="w-full grid grid-cols-4 text-center"
                    >
                      <Radio.Button value="sm">14</Radio.Button>
                      <Radio.Button value="md">16</Radio.Button>
                      <Radio.Button value="lg">18</Radio.Button>
                      <Radio.Button value="xl">20</Radio.Button>
                    </Radio.Group>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Line height
                    </label>
                    <Radio.Group
                      value={settings.lineHeight}
                      onChange={(e) => updateSettings({ lineHeight: e.target.value as EditorLineHeight })}
                      buttonStyle="solid"
                      size="small"
                      className="w-full grid grid-cols-3 text-center"
                    >
                      <Radio.Button value="compact">1.4</Radio.Button>
                      <Radio.Button value="normal">1.6</Radio.Button>
                      <Radio.Button value="relaxed">1.8</Radio.Button>
                    </Radio.Group>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-medium">Reading stats bar</span>
                  <Switch
                    size="small"
                    checked={settings.showReadingStats}
                    onChange={(checked) => updateSettings({ showReadingStats: checked })}
                  />
                </div>
              </div>
            )
          },
          {
            key: 'theme',
            label: (
              <span className="flex items-center gap-1.5 text-xs">
                <BgColorsOutlined />
                <span>Theme</span>
              </span>
            ),
            children: (
              <div className="space-y-3 pb-1">
                <Radio.Group
                  value={settings.themeMode}
                  onChange={(e) => updateSettings({ themeMode: e.target.value })}
                  buttonStyle="solid"
                  size="small"
                  className="w-full grid grid-cols-3 text-center"
                >
                  <Radio.Button value="light">
                    <SunOutlined className="mr-1" /> Light
                  </Radio.Button>
                  <Radio.Button value="dark">
                    <MoonOutlined className="mr-1" /> Dark
                  </Radio.Button>
                  <Radio.Button value="system">
                    <DesktopOutlined className="mr-1" /> System
                  </Radio.Button>
                </Radio.Group>

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-medium">Accent</span>
                  <div className="flex items-center gap-2">
                    {ACCENT_COLORS.map((c) => (
                      <Tooltip key={c.key} title={c.label}>
                        <button
                          type="button"
                          onClick={() => updateSettings({ accentColor: c.key as any })}
                          className={`w-6 h-6 rounded-full flex items-center justify-center cursor-pointer border-none ${
                            settings.accentColor === c.key ? 'ring-2 ring-offset-1 ring-slate-400' : ''
                          }`}
                          style={{ backgroundColor: c.color }}
                        >
                          {settings.accentColor === c.key && (
                            <CheckOutlined className="text-white text-[10px]" />
                          )}
                        </button>
                      </Tooltip>
                    ))}
                  </div>
                </div>
              </div>
            )
          }
        ]}
      />
    </Modal>
  );
};
