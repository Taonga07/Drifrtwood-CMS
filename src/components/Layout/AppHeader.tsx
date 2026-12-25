import React, { useMemo } from 'react';
import { Button, Dropdown, Flex, Layout, Switch, Typography, theme } from 'antd';
import type { MenuProps } from 'antd';
import {
  BranchesOutlined,
  CheckOutlined,
  DownOutlined,
  GlobalOutlined,
  LinkOutlined,
  LogoutOutlined,
  MoonOutlined,
  PlusOutlined,
  SettingOutlined,
  SunOutlined,
  UserOutlined
} from '@ant-design/icons';
import { ConnectedWebsite, GitHubBranch, GitHubRepo } from '../../types';
import { useUserSettings } from '../../context/UserSettingsContext';

const { Header } = Layout;
const { Text } = Typography;

interface AppHeaderProps {
  currentView: 'sites' | 'dashboard' | 'workspace';
  activeWebsite: ConnectedWebsite | null;
  allWebsites: ConnectedWebsite[];
  selectedRepo?: GitHubRepo;
  selectedBranch: string;
  availableBranches: GitHubBranch[];
  accountLabel: string;
  onGoHome: () => void;
  onSelectWebsite: (site: ConnectedWebsite) => void;
  onOpenAddWebsite: () => void;
  onSwitchBranch: (branchName: string) => void;
  onOpenCreateBranch: () => void;
  onOpenSettings: (tab: string) => void;
  onLogout: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  currentView,
  activeWebsite,
  allWebsites,
  selectedRepo,
  selectedBranch,
  availableBranches,
  accountLabel,
  onGoHome,
  onSelectWebsite,
  onOpenAddWebsite,
  onSwitchBranch,
  onOpenCreateBranch,
  onOpenSettings,
  onLogout
}) => {
  const { token } = theme.useToken();
  const { isDark, toggleThemeMode } = useUserSettings();

  const branchMenuItems = useMemo<MenuProps['items']>(
    () => [
      {
        key: 'branch-group',
        type: 'group',
        label: (
          <Flex justify="space-between" align="center" gap={16}>
            <span>Switch branch</span>
            <Text type="secondary" code style={{ fontSize: 11 }}>
              {selectedRepo?.name || activeWebsite?.name}
            </Text>
          </Flex>
        ),
        children: availableBranches.map((b) => ({
          key: b.name,
          icon: (
            <BranchesOutlined
              style={{
                color: b.name === selectedBranch ? token.colorPrimary : token.colorTextTertiary
              }}
            />
          ),
          label: (
            <Flex justify="space-between" align="center" gap={16} style={{ minWidth: 160 }}>
              <Text
                strong={b.name === selectedBranch}
                style={{
                  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                  fontSize: 12,
                  color: b.name === selectedBranch ? token.colorPrimary : token.colorText
                }}
              >
                {b.name}
              </Text>
              {b.name === selectedBranch && (
                <CheckOutlined style={{ color: token.colorPrimary, fontSize: 11 }} />
              )}
            </Flex>
          ),
          onClick: () => {
            if (b.name !== selectedBranch) onSwitchBranch(b.name);
          }
        }))
      },
      { type: 'divider' },
      {
        key: 'create-branch',
        icon: <PlusOutlined />,
        label: 'New branch…',
        onClick: onOpenCreateBranch
      },
      {
        key: 'branch-settings',
        icon: <SettingOutlined />,
        label: 'Branch settings…',
        onClick: () => onOpenSettings('repo')
      }
    ],
    [availableBranches, selectedBranch, selectedRepo, activeWebsite?.name, token, onSwitchBranch, onOpenCreateBranch, onOpenSettings]
  );

  const websiteMenuItems = useMemo<MenuProps['items']>(() => {
    const items: MenuProps['items'] = allWebsites.map((site) => {
      const isCurrent = site.id === activeWebsite?.id;
      return {
        key: site.id,
        label: (
          <Flex justify="space-between" align="center" gap={16} style={{ minWidth: 200 }}>
            <Flex vertical>
              <Text strong={isCurrent} style={{ fontSize: 13 }}>
                {site.name}
              </Text>
              <Text type="secondary" style={{ fontSize: 11 }}>
                {site.hugoVersion.replace(' Extended', '')} · {site.theme}
              </Text>
            </Flex>
            {isCurrent && <CheckOutlined style={{ color: token.colorPrimary, fontSize: 12 }} />}
          </Flex>
        ),
        onClick: () => onSelectWebsite(site)
      };
    });

    items.push(
      { type: 'divider' },
      {
        key: 'all-sites',
        icon: <GlobalOutlined />,
        label: 'All websites',
        onClick: onGoHome
      },
      {
        key: 'add-site',
        icon: <PlusOutlined />,
        label: 'Add website…',
        onClick: onOpenAddWebsite
      }
    );

    if (activeWebsite?.liveUrl) {
      items.push({
        key: 'open-live',
        icon: <LinkOutlined />,
        label: (
          <a href={activeWebsite.liveUrl} target="_blank" rel="noreferrer">
            Open live site
          </a>
        )
      });
    }

    return items;
  }, [allWebsites, activeWebsite, token, onSelectWebsite, onGoHome, onOpenAddWebsite]);

  const profileMenuItems = useMemo<MenuProps['items']>(
    () => [
      {
        key: 'theme-toggle',
        icon: isDark ? <MoonOutlined /> : <SunOutlined />,
        label: (
          <Flex justify="space-between" align="center" gap={16} style={{ minWidth: 160 }}>
            <span>Dark mode</span>
            <Switch size="small" checked={isDark} />
          </Flex>
        ),
        onClick: () => toggleThemeMode()
      },
      {
        key: 'settings',
        icon: <SettingOutlined />,
        label: 'Edit settings',
        onClick: () => onOpenSettings('credentials')
      },
      { type: 'divider' },
      {
        key: 'sign-out',
        icon: <LogoutOutlined />,
        danger: true,
        label: 'Sign out',
        onClick: onLogout
      }
    ],
    [isDark, toggleThemeMode, onOpenSettings, onLogout]
  );

  return (
    <Header
      style={{
        height: 52,
        lineHeight: '52px',
        padding: '0 16px',
        backgroundColor: token.colorBgContainer,
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
        flexShrink: 0,
        zIndex: 20
      }}
    >
      <Flex align="center" gap={6} style={{ minWidth: 0, overflow: 'hidden' }}>
        <Button
          id="app-header-brand"
          type="text"
          onClick={onGoHome}
          style={{
            fontWeight: 700,
            fontSize: 15,
            letterSpacing: '-0.02em',
            paddingInline: 8,
            flexShrink: 0
          }}
        >
          driftwood
        </Button>

        {currentView !== 'sites' && activeWebsite && (
          <>
            <Text type="secondary" style={{ fontSize: 13, userSelect: 'none' }}>
              /
            </Text>

            <Dropdown menu={{ items: websiteMenuItems }} trigger={['click']} placement="bottomLeft">
              <Button
                id="header-website-switcher-btn"
                type="text"
                style={{
                  fontWeight: 500,
                  fontSize: 13,
                  paddingInline: 8,
                  maxWidth: 220
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block', maxWidth: 180, verticalAlign: 'bottom' }}>
                  {activeWebsite.name}
                </span>
                <DownOutlined style={{ fontSize: 10, color: token.colorTextTertiary }} />
              </Button>
            </Dropdown>

            <Dropdown menu={{ items: branchMenuItems }} trigger={['click']} placement="bottomLeft">
              <Button
                id="header-branch-switcher-btn"
                size="small"
                icon={<BranchesOutlined />}
                style={{
                  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                  fontSize: 12,
                  flexShrink: 0
                }}
              >
                <span>{selectedBranch}</span>
                <DownOutlined style={{ fontSize: 9, marginLeft: 2 }} />
              </Button>
            </Dropdown>
          </>
        )}
      </Flex>

      <Flex align="center" gap={8} style={{ flexShrink: 0 }}>
        <Dropdown menu={{ items: profileMenuItems }} trigger={['click']} placement="bottomRight">
          <Button
            id="header-profile-btn"
            type="text"
            icon={<UserOutlined />}
            aria-label="Account and settings"
            style={{ fontSize: 13, fontWeight: 500 }}
          >
            <span style={{ maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-block', verticalAlign: 'bottom' }}>
              {accountLabel}
            </span>
            <DownOutlined style={{ fontSize: 10, color: token.colorTextTertiary }} />
          </Button>
        </Dropdown>
      </Flex>
    </Header>
  );
};
