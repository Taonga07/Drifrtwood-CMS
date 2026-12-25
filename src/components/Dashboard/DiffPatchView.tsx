import React from 'react';
import { Typography, theme } from 'antd';

const { Text } = Typography;

export function formatShortDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return d.toISOString().slice(0, 10);
}

export const DiffPatchView: React.FC<{ patch?: string }> = ({ patch }) => {
  const { token } = theme.useToken();

  if (!patch) {
    return (
      <div style={{ padding: '10px 12px' }}>
        <Text type="secondary" style={{ fontSize: 11, fontFamily: "'JetBrains Mono', ui-monospace, monospace" }}>
          No text diff available.
        </Text>
      </div>
    );
  }

  const getLineStyle = (line: string): React.CSSProperties => {
    if (line.startsWith('+') && !line.startsWith('+++')) {
      return {
        backgroundColor: token.colorSuccessBg,
        color: token.colorSuccessText
      };
    }
    if (line.startsWith('-') && !line.startsWith('---')) {
      return {
        backgroundColor: token.colorErrorBg,
        color: token.colorErrorText
      };
    }
    if (line.startsWith('@@')) {
      return {
        backgroundColor: token.colorInfoBg,
        color: token.colorInfoText
      };
    }
    return {
      color: token.colorTextSecondary
    };
  };

  return (
    <div
      style={{
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
        lineHeight: 1.55,
        overflowX: 'auto',
        backgroundColor: token.colorFillAlter,
        borderTop: `1px solid ${token.colorBorderSecondary}`
      }}
    >
      {patch.split('\n').map((line, idx) => (
        <div
          key={idx}
          style={{
            padding: '0 12px',
            whiteSpace: 'pre',
            ...getLineStyle(line)
          }}
        >
          {line || ' '}
        </div>
      ))}
    </div>
  );
};
