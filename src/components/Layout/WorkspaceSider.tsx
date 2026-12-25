import React, { useMemo } from 'react';
import { Badge, Flex, Layout, Menu, Typography, theme } from 'antd';
import type { MenuProps } from 'antd';
import {
  AppstoreOutlined,
  DashboardOutlined,
  SettingOutlined,
  WarningOutlined
} from '@ant-design/icons';
import { HugoDataFile, HugoFile, HugoMediaItem, SidebarItemConfig } from '../../types';
import {
  RawFileEntry,
  countItemsForSidebarEntry,
  renderSidebarIcon
} from '../../utils/sidebarConfig';
import { WorkspaceTab } from '../Workspace/WorkspaceView';

const { Sider } = Layout;
const { Text } = Typography;

interface WorkspaceSiderProps {
  isDark: boolean;
  currentView: 'dashboard' | 'workspace';
  workspaceTab: WorkspaceTab;
  activeSidebarItemId?: string | null;
  collapsed: boolean;
  onCollapse: (collapsed: boolean) => void;
  sidebarItems: SidebarItemConfig[];
  files: HugoFile[];
  mediaItems: HugoMediaItem[];
  dataFiles: HugoDataFile[];
  rawFiles?: RawFileEntry[];
  counts: {
    localChanges: number;
    missingSchemas: number;
  };
  onSelectDashboard: () => void;
  onSelectSidebarItem: (item: SidebarItemConfig) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
}

export const WorkspaceSider: React.FC<WorkspaceSiderProps> = ({
  isDark,
  currentView,
  workspaceTab,
  activeSidebarItemId,
  collapsed,
  onCollapse,
  sidebarItems,
  files,
  mediaItems,
  dataFiles,
  rawFiles = [],
  counts,
  onSelectDashboard,
  onSelectSidebarItem,
  onSelectTab
}) => {
  const { token } = theme.useToken();

  const selectedKey = useMemo(() => {
    if (currentView === 'dashboard') return 'dashboard';
    if (workspaceTab === 'config' || workspaceTab === 'schemas') {
      return workspaceTab;
    }
    if (activeSidebarItemId) return `nav:${activeSidebarItemId}`;
    return workspaceTab;
  }, [currentView, workspaceTab, activeSidebarItemId]);

  const renderLabel = (text: string, count?: number, warningCount?: number) => {
    if (collapsed) return text;
    return (
      <Flex justify="space-between" align="center" gap={8} style={{ width: '100%' }}>
        <Text ellipsis style={{ color: 'inherit', fontSize: 'inherit' }}>
          {text}
        </Text>
        {warningCount && warningCount > 0 ? (
          <Badge
            count={
              <Flex align="center" gap={2} style={{ color: token.colorWarning, fontSize: 11 }}>
                <WarningOutlined />
                <span className="tabular-nums">{warningCount}</span>
              </Flex>
            }
          />
        ) : typeof count === 'number' ? (
          <Text type="secondary" className="tabular-nums" style={{ fontSize: 11 }}>
            {count}
          </Text>
        ) : null}
      </Flex>
    );
  };

  const visibleItems = useMemo(
    () => sidebarItems.filter((item) => item.visible !== false),
    [sidebarItems]
  );

  const items = useMemo<MenuProps['items']>(() => {
    const next: MenuProps['items'] = [
      {
        key: 'dashboard',
        icon: <DashboardOutlined />,
        label: renderLabel('Dashboard', counts.localChanges > 0 ? counts.localChanges : undefined)
      }
    ];

    if (visibleItems.length > 0) {
      next.push({
        type: 'group',
        label: collapsed ? undefined : 'Content',
        children: visibleItems.map((item) => ({
          key: `nav:${item.id}`,
          icon: renderSidebarIcon(item.icon),
          label: renderLabel(
            item.label || item.kind,
            countItemsForSidebarEntry(item, files, mediaItems, dataFiles, rawFiles)
          )
        }))
      });
    }

    next.push({
      type: 'group',
      label: collapsed ? undefined : 'Site',
      children: [
        {
          key: 'config',
          icon: <SettingOutlined />,
          label: 'Config'
        },
        {
          key: 'schemas',
          icon: <AppstoreOutlined />,
          label: renderLabel('Schemas', undefined, counts.missingSchemas)
        }
      ]
    });

    return next;
  }, [collapsed, counts, visibleItems, files, mediaItems, dataFiles, rawFiles, token.colorWarning]);

  return (
    <Sider
      width={220}
      collapsedWidth={60}
      collapsible
      collapsed={collapsed}
      onCollapse={onCollapse}
      breakpoint="lg"
      theme={isDark ? 'dark' : 'light'}
      style={{
        backgroundColor: token.colorBgContainer,
        borderRight: `1px solid ${token.colorBorderSecondary}`,
        overflow: 'auto'
      }}
    >
      <Menu
        mode="inline"
        selectedKeys={[selectedKey]}
        items={items}
        style={{
          borderInlineEnd: 'none',
          backgroundColor: 'transparent',
          paddingTop: 8
        }}
        onClick={({ key }) => {
          if (key === 'dashboard') {
            onSelectDashboard();
          } else if (key.startsWith('nav:')) {
            const id = key.slice(4);
            const found = visibleItems.find((item) => item.id === id);
            if (found) onSelectSidebarItem(found);
          } else {
            onSelectTab(key as WorkspaceTab);
          }
        }}
      />
    </Sider>
  );
};
