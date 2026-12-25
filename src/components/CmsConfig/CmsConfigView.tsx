import React, { useState } from 'react';
import {
  Button,
  Col,
  Collapse,
  Empty,
  Flex,
  Form,
  Input,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Tooltip,
  Typography,
  theme
} from 'antd';
import {
  DeleteOutlined,
  PlusOutlined,
  ReloadOutlined,
  SlidersOutlined
} from '@ant-design/icons';
import {
  ConfigSchema,
  HugoDataFile,
  HugoFile,
  HugoMediaItem,
  SidebarIconName,
  SidebarItemConfig
} from '../../types';
import {
  RawFileEntry,
  SIDEBAR_ICON_OPTIONS,
  countItemsForSidebarEntry,
  getEffectiveSidebarItems,
  renderSidebarIcon
} from '../../utils/sidebarConfig';

const { Title, Text } = Typography;

interface CmsConfigViewProps {
  config: ConfigSchema;
  files?: HugoFile[];
  mediaItems?: HugoMediaItem[];
  dataFiles?: HugoDataFile[];
  rawFiles?: RawFileEntry[];
  embedded?: boolean;
  onChange: (patch: Partial<ConfigSchema>) => void;
  onReset: () => void;
}

const KIND_OPTIONS: { value: SidebarItemConfig['kind']; label: string }[] = [
  { value: 'pages', label: 'Pages' },
  { value: 'media', label: 'Media' },
  { value: 'data', label: 'Data' },
  { value: 'raw', label: 'Raw files' }
];

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Drafts' }
];

const FORMAT_FILTER_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'yaml', label: 'YAML' },
  { value: 'json', label: 'JSON' },
  { value: 'toml', label: 'TOML' }
];

const CORE_PATHS: {
  key: keyof Pick<ConfigSchema, 'configPath' | 'contentPath' | 'mediaPath' | 'dataPath'>;
  label: string;
  placeholder: string;
}[] = [
  { key: 'configPath', label: 'Config file', placeholder: 'hugo.toml' },
  { key: 'contentPath', label: 'Content', placeholder: 'content' },
  { key: 'mediaPath', label: 'Media', placeholder: 'static/images' },
  { key: 'dataPath', label: 'Data', placeholder: 'data' }
];

const ADVANCED_PATHS: {
  key: keyof Pick<
    ConfigSchema,
    'layoutsPath' | 'shortcodesPath' | 'partialsPath' | 'archetypesPath'
  >;
  label: string;
  placeholder: string;
}[] = [
  { key: 'layoutsPath', label: 'Layouts', placeholder: 'layouts' },
  { key: 'shortcodesPath', label: 'Shortcodes', placeholder: 'layouts/shortcodes' },
  { key: 'partialsPath', label: 'Partials', placeholder: 'layouts/partials' },
  { key: 'archetypesPath', label: 'Archetypes', placeholder: 'archetypes' }
];

export const CmsConfigView: React.FC<CmsConfigViewProps> = ({
  config,
  files = [],
  mediaItems = [],
  dataFiles = [],
  rawFiles = [],
  embedded = false,
  onChange,
  onReset
}) => {
  const { token } = theme.useToken();
  const sidebarItems = getEffectiveSidebarItems(config);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const updateItem = (id: string, patch: Partial<SidebarItemConfig>) => {
    const next = sidebarItems.map((item) => {
      if (item.id !== id) return item;
      const updated = { ...item, ...patch };
      if (patch.kind && patch.kind !== item.kind) {
        if (patch.kind === 'pages') {
          updated.pathPrefix = config.contentPath || 'content';
          updated.extensions = '.md, .markdown';
          updated.statusFilter = 'all';
          updated.formatFilter = undefined;
        } else if (patch.kind === 'media') {
          updated.pathPrefix = config.mediaPath || 'static/images';
          updated.extensions = '';
          updated.statusFilter = undefined;
          updated.tagFilter = undefined;
          updated.formatFilter = undefined;
        } else if (patch.kind === 'raw') {
          updated.pathPrefix = '';
          updated.extensions = '';
          updated.statusFilter = undefined;
          updated.tagFilter = undefined;
          updated.formatFilter = undefined;
        } else {
          updated.pathPrefix = config.dataPath || 'data';
          updated.extensions = '';
          updated.formatFilter = 'all';
          updated.statusFilter = undefined;
          updated.tagFilter = undefined;
        }
      }
      return updated;
    });
    onChange({ sidebarItems: next });
  };

  const removeItem = (id: string) => {
    onChange({ sidebarItems: sidebarItems.filter((item) => item.id !== id) });
  };

  const addItem = () => {
    const newItem: SidebarItemConfig = {
      id: `section-${Date.now()}`,
      label: 'Posts',
      icon: 'markdown',
      visible: true,
      kind: 'pages',
      pathPrefix: `${(config.contentPath || 'content').replace(/\/+$/, '')}/posts`,
      extensions: '.md, .markdown',
      statusFilter: 'all',
      tagFilter: '',
      searchFilter: ''
    };
    onChange({ sidebarItems: [...sidebarItems, newItem] });
  };

  return (
    <Flex vertical gap={20} style={{ paddingTop: embedded ? 4 : 0 }}>
      {/* Header */}
      <Flex
        justify="space-between"
        align="center"
        gap={12}
        wrap
        style={{
          paddingBottom: 12,
          borderBottom: `1px solid ${token.colorBorderSecondary}`
        }}
      >
        {!embedded ? (
          <Title level={4} style={{ margin: 0 }}>
            Workspace
          </Title>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>
            Set your production branch, folders, and default sidebar views (each view sets a root folder and optional hidden filters — all files remain accessible).
          </Text>
        )}
        <Popconfirm title="Reset workspace settings to defaults?" onConfirm={onReset} okText="Reset">
          <Button size="small" type="text" icon={<ReloadOutlined />}>
            Reset defaults
          </Button>
        </Popconfirm>
      </Flex>

      {/* General & folders */}
      <Flex vertical gap={8}>
        <Text strong style={{ fontSize: 13 }}>
          General & folders
        </Text>
        <Form layout="vertical" size="small">
          <Row gutter={[12, 0]}>
            <Col xs={24} sm={12} lg={5}>
              <Form.Item label="Production branch" style={{ marginBottom: 8 }}>
                <Input
                  value={config.productionBranch ?? 'main'}
                  onChange={(e) => onChange({ productionBranch: e.target.value })}
                  placeholder="main"
                  className="font-mono"
                />
              </Form.Item>
            </Col>
            {CORE_PATHS.map(({ key, label, placeholder }) => (
              <Col xs={12} sm={6} lg={key === 'configPath' ? 5 : 4} key={key}>
                <Form.Item label={label} style={{ marginBottom: 8 }}>
                  <Input
                    value={String(config[key] ?? '')}
                    onChange={(e) => onChange({ [key]: e.target.value })}
                    placeholder={placeholder}
                    className="font-mono"
                  />
                </Form.Item>
              </Col>
            ))}
          </Row>
        </Form>

        <Collapse
          size="small"
          ghost
          items={[
            {
              key: 'more-paths',
              label: (
                <Text type="secondary" style={{ fontSize: 12 }}>
                  More folders
                </Text>
              ),
              children: (
                <Form layout="vertical" size="small">
                  <Row gutter={[12, 0]}>
                    {ADVANCED_PATHS.map(({ key, label, placeholder }) => (
                      <Col xs={12} sm={6} key={key}>
                        <Form.Item label={label} style={{ marginBottom: 4 }}>
                          <Input
                            value={String(config[key] ?? '')}
                            onChange={(e) => onChange({ [key]: e.target.value })}
                            placeholder={placeholder}
                            className="font-mono"
                          />
                        </Form.Item>
                      </Col>
                    ))}
                  </Row>
                </Form>
              )
            }
          ]}
        />
      </Flex>

      {/* Sidebar views */}
      <Flex
        vertical
        gap={10}
        style={{
          paddingTop: 12,
          borderTop: `1px solid ${token.colorBorderSecondary}`
        }}
      >
        <Flex justify="space-between" align="center">
          <Text strong style={{ fontSize: 13 }}>
            Sidebar views
          </Text>
          <Button size="small" type="primary" icon={<PlusOutlined />} onClick={addItem}>
            Add view
          </Button>
        </Flex>

        {sidebarItems.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="No sidebar views configured."
          />
        ) : (
          <Flex vertical>
            {sidebarItems.length > 0 && (
              <Row
                gutter={[8, 0]}
                style={{
                  padding: '0 4px 6px',
                  borderBottom: `1px solid ${token.colorBorderSecondary}`
                }}
              >
                <Col xs={0} md={1} />
                <Col xs={0} md={6}>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Name
                  </Text>
                </Col>
                <Col xs={0} md={4}>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Type
                  </Text>
                </Col>
                <Col xs={0} md={8}>
                  <Text type="secondary" style={{ fontSize: 11 }}>
                    Folder
                  </Text>
                </Col>
                <Col xs={0} md={5} />
              </Row>
            )}

            {sidebarItems.map((item) => {
              const matchCount = countItemsForSidebarEntry(
                item,
                files,
                mediaItems,
                dataFiles,
                rawFiles
              );
              const isOpen = Boolean(expandedIds[item.id]);
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '8px 4px',
                    borderBottom: `1px solid ${token.colorBorderSecondary}`,
                    opacity: item.visible ? 1 : 0.6
                  }}
                >
                  <Row gutter={[8, 8]} align="middle">
                    <Col xs={4} md={1}>
                      <Switch
                        size="small"
                        checked={item.visible}
                        onChange={(visible) => updateItem(item.id, { visible })}
                      />
                    </Col>
                    <Col xs={20} md={6}>
                      <Input
                        size="small"
                        variant="filled"
                        prefix={
                          <span style={{ color: token.colorTextSecondary, display: 'inline-flex' }}>
                            {renderSidebarIcon(item.icon)}
                          </span>
                        }
                        value={item.label}
                        onChange={(e) => updateItem(item.id, { label: e.target.value })}
                        placeholder="View name"
                      />
                    </Col>
                    <Col xs={10} md={4}>
                      <Select
                        size="small"
                        variant="filled"
                        style={{ width: '100%' }}
                        value={item.kind}
                        onChange={(kind: SidebarItemConfig['kind']) => updateItem(item.id, { kind })}
                        options={KIND_OPTIONS}
                      />
                    </Col>
                    <Col xs={14} md={8}>
                      <Input
                        size="small"
                        variant="filled"
                        value={item.pathPrefix}
                        onChange={(e) => updateItem(item.id, { pathPrefix: e.target.value })}
                        placeholder={item.kind === 'raw' ? 'All files' : 'content/posts'}
                        className="font-mono"
                      />
                    </Col>
                    <Col xs={24} md={5}>
                      <Flex justify="end" align="center" gap={6}>
                        <Text
                          type="secondary"
                          className="tabular-nums"
                          style={{ fontSize: 11, marginRight: 4 }}
                        >
                          {matchCount}
                        </Text>
                        <Tooltip title="Filters & icon">
                          <Button
                            size="small"
                            type={isOpen ? 'default' : 'text'}
                            icon={<SlidersOutlined />}
                            onClick={() => toggleExpanded(item.id)}
                          />
                        </Tooltip>
                        <Popconfirm
                          title={`Remove "${item.label || 'this view'}"?`}
                          okText="Remove"
                          okButtonProps={{ danger: true }}
                          onConfirm={() => removeItem(item.id)}
                        >
                          <Tooltip title="Remove">
                            <Button size="small" type="text" danger icon={<DeleteOutlined />} />
                          </Tooltip>
                        </Popconfirm>
                      </Flex>
                    </Col>
                  </Row>

                  {isOpen && (
                    <Form
                      layout="vertical"
                      size="small"
                      style={{
                        marginTop: 10,
                        padding: '10px 12px 2px',
                        borderRadius: token.borderRadiusSM,
                        backgroundColor: token.colorFillQuaternary
                      }}
                    >
                      <Row gutter={[12, 0]}>
                        <Col xs={12} sm={6}>
                          <Form.Item label="Icon" style={{ marginBottom: 8 }}>
                            <Select
                              value={item.icon}
                              onChange={(icon: SidebarIconName) => updateItem(item.id, { icon })}
                              options={SIDEBAR_ICON_OPTIONS.map((opt) => ({
                                value: opt.value,
                                label: (
                                  <Space size={6}>
                                    {renderSidebarIcon(opt.value)}
                                    <span>{opt.label}</span>
                                  </Space>
                                )
                              }))}
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} sm={6}>
                          <Form.Item label="Exclude paths" style={{ marginBottom: 8 }}>
                            <Input
                              value={item.excludePaths || ''}
                              onChange={(e) => updateItem(item.id, { excludePaths: e.target.value })}
                              placeholder="content/blog"
                              className="font-mono"
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} sm={6}>
                          <Form.Item label="Extensions" style={{ marginBottom: 8 }}>
                            <Input
                              value={item.extensions || ''}
                              onChange={(e) => updateItem(item.id, { extensions: e.target.value })}
                              placeholder={
                                item.kind === 'media'
                                  ? '.png, .jpg'
                                  : item.kind === 'data'
                                  ? '.yaml, .json'
                                  : item.kind === 'raw'
                                  ? '.html, .toml'
                                  : '.md'
                              }
                              className="font-mono"
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} sm={6}>
                          <Form.Item label="Path contains" style={{ marginBottom: 8 }}>
                            <Input
                              value={item.searchFilter || ''}
                              onChange={(e) => updateItem(item.id, { searchFilter: e.target.value })}
                              placeholder="Optional"
                            />
                          </Form.Item>
                        </Col>
                        <Col xs={12} sm={6}>
                          <Form.Item label="Path regex (hidden filter)" style={{ marginBottom: 8 }}>
                            <Input
                              value={item.pathRegex || ''}
                              onChange={(e) => updateItem(item.id, { pathRegex: e.target.value })}
                              placeholder="e.g. ^content/(?!archive)"
                              className="font-mono"
                            />
                          </Form.Item>
                        </Col>
                        {item.kind === 'pages' && (
                          <>
                            <Col xs={12} sm={6}>
                              <Form.Item label="Status" style={{ marginBottom: 8 }}>
                                <Select
                                  value={item.statusFilter || 'all'}
                                  onChange={(statusFilter) =>
                                    updateItem(item.id, { statusFilter })
                                  }
                                  options={STATUS_FILTER_OPTIONS}
                                />
                              </Form.Item>
                            </Col>
                            <Col xs={12} sm={6}>
                              <Form.Item label="Tag" style={{ marginBottom: 8 }}>
                                <Input
                                  value={item.tagFilter || ''}
                                  onChange={(e) => updateItem(item.id, { tagFilter: e.target.value })}
                                  placeholder="Optional"
                                />
                              </Form.Item>
                            </Col>
                          </>
                        )}
                        {item.kind === 'data' && (
                          <Col xs={12} sm={6}>
                            <Form.Item label="Format" style={{ marginBottom: 8 }}>
                              <Select
                                value={item.formatFilter || 'all'}
                                onChange={(formatFilter) => updateItem(item.id, { formatFilter })}
                                options={FORMAT_FILTER_OPTIONS}
                              />
                            </Form.Item>
                          </Col>
                        )}
                      </Row>
                    </Form>
                  )}
                </div>
              );
            })}
          </Flex>
        )}
      </Flex>
    </Flex>
  );
};
