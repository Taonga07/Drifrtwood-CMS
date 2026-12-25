import React, { useMemo } from 'react';
import { Card, Statistic, Typography, theme } from 'antd';
import { WarningOutlined } from '@ant-design/icons';
import { HugoFile, HugoLayoutFile } from '../../types';

const { Text } = Typography;

interface DashboardStatsBarProps {
  files: HugoFile[];
  mediaCount: number;
  dataCount: number;
  layoutFiles: HugoLayoutFile[];
  missingDataSchemas?: number;
  onNavigateView: (view: string) => void;
}

export const DashboardStatsBar: React.FC<DashboardStatsBarProps> = ({
  files,
  mediaCount,
  dataCount,
  layoutFiles,
  missingDataSchemas = 0,
  onNavigateView
}) => {
  const { token } = theme.useToken();

  const items = useMemo(() => {
    const posts = files.filter((f) => f.type === 'post').length;
    const pages = files.filter((f) => f.type === 'page').length;
    const drafts = files.filter((f) => f.frontmatter?.draft === true).length;
    const published = files.length - drafts;
    const missingLayouts = layoutFiles.filter((f) => !f.hasSchema || Boolean(f.schemaError)).length;
    const totalMissing = missingLayouts + missingDataSchemas;

    return [
      { label: 'Posts', value: posts, nav: 'pages' },
      { label: 'Pages', value: pages, nav: 'pages' },
      { label: 'Drafts', value: drafts, nav: 'pages' },
      { label: 'Published', value: published, nav: 'pages' },
      { label: 'Media', value: mediaCount, nav: 'media' },
      { label: 'Data', value: dataCount, nav: 'data' },
      {
        label: 'Schemas',
        value: layoutFiles.length + dataCount,
        nav: 'schemas',
        warn: totalMissing > 0 ? `${totalMissing} missing` : undefined
      }
    ];
  }, [files, mediaCount, dataCount, layoutFiles, missingDataSchemas]);

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
        gap: 12
      }}
    >
      {items.map((item) => (
        <Card
          key={item.label}
          size="small"
          hoverable
          onClick={() => onNavigateView(item.nav)}
          styles={{ body: { padding: '12px 16px' } }}
        >
          <Statistic
            title={
              <Text type="secondary" style={{ fontSize: 12 }}>
                {item.label}
              </Text>
            }
            value={item.value}
            styles={{
              content: {
                fontSize: 22,
                fontWeight: 600,
                fontVariantNumeric: 'tabular-nums',
                lineHeight: 1.25
              }
            }}
            suffix={
              item.warn ? (
                <Text style={{ fontSize: 11, color: token.colorWarning, fontWeight: 500, marginLeft: 4 }}>
                  <WarningOutlined style={{ marginRight: 3 }} />
                  {item.warn}
                </Text>
              ) : undefined
            }
          />
        </Card>
      ))}
    </div>
  );
};
