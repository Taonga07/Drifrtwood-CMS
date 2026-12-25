import React, { useState, useEffect, useCallback } from 'react';
import {
  App,
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Input,
  Popconfirm,
  Row,
  Segmented,
  Space,
  Table,
  Tag,
  Typography,
  theme
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  AppstoreOutlined,
  BarsOutlined,
  DeleteOutlined,
  ExportOutlined,
  FolderOpenOutlined,
  GithubOutlined,
  PlusOutlined,
  SearchOutlined
} from '@ant-design/icons';
import { ConnectedWebsite } from '../../types';
import { websiteService } from '../../services/websiteService';
import { localFolderService } from '../../services/localFolderService';
import { CreateWebsiteModal } from './CreateWebsiteModal';
import { DeviceCredentials } from '../../services/deviceCredentialsService';

const { Title, Text, Link } = Typography;

interface ConnectedWebsitesListProps {
  websites?: ConnectedWebsite[];
  onWebsitesChanged?: (sites: ConnectedWebsite[]) => void;
  onSelectSiteToEdit: (site: ConnectedWebsite) => void;
  onCreateNewSite?: (tab?: 'github_repo' | 'local_folder' | 'create_new') => void;
  onOpenCredentials: () => void;
  isDark?: boolean;
  activeSiteId?: string;
  deviceCredentials?: DeviceCredentials | null;
  onCredentialsUpdated?: (creds: DeviceCredentials | null) => void;
}

export const ConnectedWebsitesList: React.FC<ConnectedWebsitesListProps> = ({
  websites: controlledWebsites,
  onWebsitesChanged,
  onSelectSiteToEdit,
  onCreateNewSite,
  onOpenCredentials,
  isDark = false,
  activeSiteId,
  deviceCredentials
}) => {
  const { message } = App.useApp();
  const { token } = theme.useToken();

  const [localWebsites, setLocalWebsites] = useState<ConnectedWebsite[]>(() =>
    websiteService.getWebsites(false)
  );
  const websites = controlledWebsites ?? localWebsites;

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createModalTab, setCreateModalTab] = useState<'github_repo' | 'local_folder' | 'create_new'>('github_repo');

  const hasGithubKey = Boolean(
    deviceCredentials?.githubToken && !deviceCredentials?.isDemo
  );

  const reloadLocal = useCallback(() => {
    const fresh = [...websiteService.getWebsites(false)];
    setLocalWebsites(fresh);
    onWebsitesChanged?.(fresh);
  }, [onWebsitesChanged]);

  useEffect(() => {
    if (!controlledWebsites) reloadLocal();
  }, [controlledWebsites, reloadLocal]);

  const openAddModal = (tab: 'github_repo' | 'local_folder') => {
    if (onCreateNewSite) onCreateNewSite(tab);
    else {
      setCreateModalTab(tab);
      setCreateModalOpen(true);
    }
  };

  const handleDeleteSite = async (site: ConnectedWebsite, e?: React.MouseEvent) => {
    e?.stopPropagation();
    websiteService.deleteWebsite(site.id);
    if (site.storageMode === 'local_folder') {
      await localFolderService.unbindSite(site.id);
    }
    reloadLocal();
    message.success(`Removed "${site.name}"`);
  };

  const filteredWebsites = websites.filter((site) => {
    const q = searchQuery.toLowerCase();
    return (
      site.name.toLowerCase().includes(q) ||
      site.theme.toLowerCase().includes(q) ||
      site.liveUrl.toLowerCase().includes(q) ||
      (site.repository?.full_name || '').toLowerCase().includes(q) ||
      (site.localFolderName || '').toLowerCase().includes(q) ||
      site.description.toLowerCase().includes(q)
    );
  });

  const formatCleanUrl = (url: string) => url.replace(/^https?:\/\//, '');

  const getCustomDescription = (site: ConnectedWebsite) => {
    const desc = site.description?.trim();
    if (!desc) return null;
    if (desc.startsWith('GitHub repository ')) return null;
    if (desc.startsWith('Local folder: ')) return null;
    return desc;
  };

  const renderSource = (site: ConnectedWebsite) => {
    if (site.repository) {
      return (
        <Space size={4}>
          <GithubOutlined style={{ color: token.colorTextTertiary }} />
          <Text type="secondary" code style={{ fontSize: 11 }}>
            {site.repository.full_name} ({site.repository.branch})
          </Text>
        </Space>
      );
    }
    if (site.storageMode === 'local_folder') {
      return (
        <Space size={4}>
          <FolderOpenOutlined style={{ color: token.colorTextTertiary }} />
          <Text type="secondary" code style={{ fontSize: 11 }}>
            {site.localFolderName || 'Local folder'}
          </Text>
        </Space>
      );
    }
    return <Text type="secondary" style={{ fontSize: 12 }}>Browser local</Text>;
  };

  const tableColumns: ColumnsType<ConnectedWebsite> = [
    {
      title: 'Website',
      dataIndex: 'name',
      key: 'name',
      render: (name: string, site) => (
        <Space size={8}>
          <Text strong>{name}</Text>
          {activeSiteId === site.id && (
            <Tag color="processing" bordered={false} style={{ margin: 0 }}>
              Active
            </Tag>
          )}
        </Space>
      )
    },
    {
      title: 'Source',
      key: 'source',
      render: (_, site) => renderSource(site)
    },
    {
      title: 'Live URL',
      key: 'liveUrl',
      render: (_, site) =>
        site.liveUrl?.trim() ? (
          <Link
            href={site.liveUrl}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            style={{ fontSize: 12 }}
          >
            {formatCleanUrl(site.liveUrl)} <ExportOutlined style={{ fontSize: 10 }} />
          </Link>
        ) : (
          <Text type="secondary">—</Text>
        )
    },
    {
      title: 'Content',
      key: 'content',
      render: (_, site) => (
        <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
          {site.postCount ?? 0} posts · {site.pageCount ?? 0} pages · {site.mediaCount ?? 0} media · {site.dataFilesCount ?? 0} data
        </Text>
      )
    },
    {
      title: '',
      key: 'actions',
      width: 48,
      align: 'right',
      render: (_, site) => (
        <div onClick={(e) => e.stopPropagation()}>
          <Popconfirm
            title="Remove website from list?"
            description="Only removes it locally; your repo and folder stay untouched."
            okText="Remove"
            okButtonProps={{ danger: true }}
            onConfirm={(e) => handleDeleteSite(site, e)}
          >
            <Button
              type="text"
              size="small"
              danger
              icon={<DeleteOutlined />}
              aria-label={`Remove ${site.name}`}
            />
          </Popconfirm>
        </div>
      )
    }
  ];

  return (
    <Flex vertical gap={20} style={{ maxWidth: 1120, margin: '0 auto', padding: '12px 0' }}>
      <Flex justify="space-between" align="flex-end" gap={16} wrap>
        <div>
          <Title level={2} style={{ margin: 0 }}>
            Websites
          </Title>
          <Text type="secondary" className="tabular-nums">
            {websites.length} site{websites.length === 1 ? '' : 's'}
          </Text>
        </div>

        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => openAddModal(hasGithubKey ? 'github_repo' : 'local_folder')}
        >
          Add website
        </Button>
      </Flex>

      <Flex justify="space-between" align="center" gap={12} wrap>
        <Input
          prefix={<SearchOutlined style={{ color: token.colorTextTertiary }} />}
          placeholder="Filter websites…"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          allowClear
          style={{ maxWidth: 280 }}
        />

        <Segmented
          value={viewMode}
          onChange={(val) => setViewMode(val as 'grid' | 'table')}
          options={[
            { value: 'grid', icon: <AppstoreOutlined /> },
            { value: 'table', icon: <BarsOutlined /> }
          ]}
        />
      </Flex>

      {filteredWebsites.length === 0 ? (
        <Card>
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={websites.length === 0 ? 'No websites yet.' : 'No matching websites.'}
          >
            {websites.length === 0 && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => openAddModal(hasGithubKey ? 'github_repo' : 'local_folder')}
              >
                Add website
              </Button>
            )}
          </Empty>
        </Card>
      ) : viewMode === 'grid' ? (
        <Row gutter={[16, 16]}>
          {filteredWebsites.map((site) => {
            const isActive = activeSiteId === site.id;
            const desc = getCustomDescription(site);
            return (
              <Col xs={24} md={12} key={site.id}>
                <Card
                  hoverable
                  onClick={() => onSelectSiteToEdit(site)}
                  style={{
                    borderColor: isActive ? token.colorPrimary : undefined,
                    height: '100%'
                  }}
                >
                  <Flex vertical gap={8}>
                    <Flex justify="space-between" align="flex-start" gap={8}>
                      <div style={{ minWidth: 0 }}>
                        <Space size={8}>
                          <Text strong style={{ fontSize: 16 }}>
                            {site.name}
                          </Text>
                          {isActive && (
                            <Tag color="processing" bordered={false} style={{ margin: 0 }}>
                              Active
                            </Tag>
                          )}
                        </Space>
                        {desc && (
                          <Text type="secondary" ellipsis style={{ display: 'block', fontSize: 12, marginTop: 2 }}>
                            {desc}
                          </Text>
                        )}
                      </div>
                      <div onClick={(e) => e.stopPropagation()}>
                        <Popconfirm
                          title="Remove website from list?"
                          description="Only removes it locally; your repo and folder stay untouched."
                          okText="Remove"
                          okButtonProps={{ danger: true }}
                          onConfirm={(e) => handleDeleteSite(site, e)}
                        >
                          <Button
                            type="text"
                            size="small"
                            danger
                            icon={<DeleteOutlined />}
                            aria-label={`Remove ${site.name}`}
                          />
                        </Popconfirm>
                      </div>
                    </Flex>

                    <Flex align="center" gap={8} wrap>
                      {renderSource(site)}
                      {site.liveUrl?.trim() && (
                        <>
                          <Text type="secondary">·</Text>
                          <Link
                            href={site.liveUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            style={{ fontSize: 12 }}
                          >
                            {formatCleanUrl(site.liveUrl)} <ExportOutlined style={{ fontSize: 10 }} />
                          </Link>
                        </>
                      )}
                    </Flex>

                    <Text type="secondary" className="tabular-nums" style={{ fontSize: 12 }}>
                      {site.postCount ?? 0} posts · {site.pageCount ?? 0} pages · {site.mediaCount ?? 0} media ·{' '}
                      {site.dataFilesCount ?? 0} data
                    </Text>
                  </Flex>
                </Card>
              </Col>
            );
          })}
        </Row>
      ) : (
        <Card styles={{ body: { padding: 0 } }}>
          <Table
            rowKey="id"
            columns={tableColumns}
            dataSource={filteredWebsites}
            pagination={false}
            size="middle"
            onRow={(site) => ({
              onClick: () => onSelectSiteToEdit(site),
              style: { cursor: 'pointer' }
            })}
          />
        </Card>
      )}

      <CreateWebsiteModal
        open={createModalOpen}
        initialTab={createModalTab}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(newSite, editImmediately) => {
          setCreateModalOpen(false);
          reloadLocal();
          if (editImmediately) onSelectSiteToEdit(newSite);
        }}
        onOpenCredentials={onOpenCredentials}
        isDark={isDark}
        githubToken={deviceCredentials?.githubToken}
        githubUsername={deviceCredentials?.githubUser?.login}
        commitAuthorName={deviceCredentials?.commitAuthorName}
        commitAuthorEmail={deviceCredentials?.commitAuthorEmail}
        isDemo={deviceCredentials?.isDemo ?? !deviceCredentials?.githubToken}
      />
    </Flex>
  );
};
