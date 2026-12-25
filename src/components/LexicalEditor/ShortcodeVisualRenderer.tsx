import React, { useMemo } from 'react';
import {
  Alert,
  Button,
  Card,
  Carousel,
  Collapse,
  Descriptions,
  Empty,
  Image,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography
} from 'antd';
import {
  ArrowRightOutlined,
  DatabaseOutlined,
  PictureOutlined
} from '@ant-design/icons';
import { HugoDataFile } from '../../types';
import { parseHugoShortcode, splitBodySegments } from './HugoShortcodeParser';
import { LexicalMediaEntry } from './LexicalSchemaContext';
import { resolveMediaSrc as resolveMediaPreviewUrl } from '../../utils/path';
import { getNestedValue as lookupNestedKey } from '../../services/dataParser';

const { Text, Paragraph } = Typography;

export interface ShortcodeVisualRendererProps {
  name: string;
  args: Record<string, string>;
  positionalArgs?: string[];
  body?: string;
  dataFiles?: HugoDataFile[];
  availableMedia?: LexicalMediaEntry[];
  isDark?: boolean;
}

export function isRichVisualShortcode(name: string): boolean {
  const n = name.toLowerCase();
  return [
    'carousel',
    'slides',
    'slider',
    'gallery',
    'notice',
    'callout',
    'alert',
    'tip',
    'warning',
    'note',
    'info',
    'admonition',
    'tabs',
    'tabgroup',
    'accordion',
    'collapse',
    'details',
    'faq',
    'card',
    'feature',
    'cta',
    'hero',
    'banner',
    'testimonial',
    'button',
    'btn',
    'figure',
    'image',
    'img',
    'stat',
    'metric',
    'kpi',
    'data',
    'hugo-data',
    'dataset'
  ].includes(n);
}

function matchDataFile(dataFiles: HugoDataFile[], ref: string): HugoDataFile | undefined {
  if (!ref) return undefined;
  const norm = ref.trim().replace(/^\/+/, '').replace(/\\/g, '/').toLowerCase();
  const stripped = norm.replace(/^data\//, '').replace(/\.(yaml|yml|json|toml)$/i, '');

  return dataFiles.find((df) => {
    const p = df.path.replace(/\\/g, '/').toLowerCase();
    const pStripped = p.replace(/^data\//, '').replace(/\.(yaml|yml|json|toml)$/i, '');
    return p === norm || pStripped === stripped || df.name.toLowerCase() === norm;
  });
}

function extractSubItems(body: string): Array<{
  name: string;
  args: Record<string, string>;
  positionalArgs: string[];
  body: string;
}> {
  const segments = splitBodySegments(body || '');
  return segments
    .filter((s) => s.kind === 'shortcode')
    .map((s) => {
      const parsed = parseHugoShortcode(s.raw);
      return {
        name: parsed.name,
        args: parsed.args,
        positionalArgs: parsed.positionalArgs,
        body: parsed.body
      };
    });
}

function mapAlertType(
  shortcodeName: string,
  argType?: string
): 'info' | 'success' | 'warning' | 'error' {
  const raw = (argType || shortcodeName || '').toLowerCase();
  if (raw.includes('warn') || raw.includes('caution')) return 'warning';
  if (raw.includes('error') || raw.includes('danger') || raw.includes('important')) return 'error';
  if (raw.includes('tip') || raw.includes('success') || raw.includes('check')) return 'success';
  return 'info';
}

export const ShortcodeVisualRenderer: React.FC<ShortcodeVisualRendererProps> = ({
  name,
  args,
  positionalArgs = [],
  body = '',
  dataFiles = [],
  availableMedia = [],
  isDark = false
}) => {
  const lower = name.toLowerCase();
  const subItems = useMemo(() => extractSubItems(body), [body]);

  // 1. Carousel / Slides / Slider / Gallery
  if (lower === 'carousel' || lower === 'slides' || lower === 'slider' || lower === 'gallery') {
    const slides: Array<{ src?: string; title?: string; caption?: string; body?: string }> = [];

    if (subItems.length > 0) {
      for (const item of subItems) {
        slides.push({
          src: item.args.src || item.args.image || item.args.img || item.positionalArgs[0],
          title: item.args.title || item.args.heading || item.args.label,
          caption: item.args.caption || item.args.alt || item.args.subtitle,
          body: item.body?.trim()
        });
      }
    } else {
      const listRaw = args.images || args.slides || args.items || '';
      const paths = listRaw
        ? listRaw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean)
        : body
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean);

      for (const entry of paths) {
        if (/\.(png|jpe?g|webp|gif|svg|avif)(\?.*)?$/i.test(entry) || entry.startsWith('/') || entry.startsWith('http')) {
          slides.push({ src: entry, caption: args.caption || args.title });
        } else {
          slides.push({ title: entry });
        }
      }
    }

    if (slides.length === 0) {
      slides.push(
        { title: 'Slide 1', caption: 'Add slide sub-shortcodes or image paths to populate this carousel' },
        { title: 'Slide 2', caption: 'Users can swipe or click arrows in preview mode' }
      );
    }

    return (
      <div className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700">
        <Carousel
          arrows
          dots
          autoplay={args.autoplay === 'true'}
          effect={args.effect === 'fade' ? 'fade' : 'scrollx'}
        >
          {slides.map((slide, idx) => {
            const imgUrl = resolveMediaPreviewUrl(slide.src, availableMedia);
            return (
              <div key={idx}>
                <div
                  className={`relative flex flex-col items-center justify-center min-h-[190px] max-h-[280px] overflow-hidden ${
                    isDark ? 'bg-slate-800/90 text-slate-100' : 'bg-slate-900 text-white'
                  }`}
                >
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={slide.caption || slide.title || `Slide ${idx + 1}`}
                      className="w-full h-[220px] object-cover"
                      onError={(e) => {
                        (e.currentTarget as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 px-6 py-10 text-center">
                      <PictureOutlined className="text-2xl opacity-60" />
                      <div className="text-base font-semibold">
                        {slide.title || `Slide ${idx + 1}`}
                      </div>
                      {(slide.caption || slide.body) && (
                        <div className="text-xs opacity-75 max-w-md">
                          {slide.caption || slide.body}
                        </div>
                      )}
                    </div>
                  )}

                  {imgUrl && (slide.title || slide.caption || slide.body) && (
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-4 pt-6 pb-6 text-white">
                      {slide.title && <div className="text-sm font-semibold">{slide.title}</div>}
                      {(slide.caption || slide.body) && (
                        <div className="text-xs text-white/85">{slide.caption || slide.body}</div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </Carousel>
      </div>
    );
  }

  // 2. Notice / Callout / Alert / Tip / Warning / Note / Info
  if (
    ['notice', 'callout', 'alert', 'tip', 'warning', 'note', 'info', 'admonition'].includes(lower)
  ) {
    const alertType = mapAlertType(lower, args.type || args.kind || args.level || positionalArgs[0]);
    const title = args.title || args.heading || positionalArgs[1] || alertType.toUpperCase();
    const description = body.trim() || args.text || args.message || args.content || undefined;
    return (
      <Alert
        showIcon
        type={alertType}
        title={title}
        description={description ? <span className="whitespace-pre-wrap">{description}</span> : undefined}
      />
    );
  }

  // 3. Tabs
  if (lower === 'tabs' || lower === 'tabgroup') {
    const items =
      subItems.length > 0
        ? subItems.map((item, idx) => ({
            key: String(idx),
            label: item.args.title || item.args.label || item.args.name || item.positionalArgs[0] || `Tab ${idx + 1}`,
            children: (
              <div className="text-sm whitespace-pre-wrap py-1">
                {item.body.trim() || item.args.content || 'Empty tab content'}
              </div>
            )
          }))
        : [
            {
              key: '0',
              label: args.title || 'Tab 1',
              children: <div className="text-sm whitespace-pre-wrap py-1">{body.trim() || 'Add nested tab shortcodes.'}</div>
            }
          ];
    return (
      <div className="px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60">
        <Tabs items={items} size="small" />
      </div>
    );
  }

  // 4. Accordion / Collapse / Details / FAQ
  if (['accordion', 'collapse', 'details', 'faq'].includes(lower)) {
    const items =
      subItems.length > 0
        ? subItems.map((item, idx) => ({
            key: String(idx),
            label: item.args.title || item.args.question || item.args.summary || item.positionalArgs[0] || `Item ${idx + 1}`,
            children: (
              <div className="text-sm whitespace-pre-wrap">
                {item.body.trim() || item.args.answer || item.args.content || '—'}
              </div>
            )
          }))
        : [
            {
              key: '0',
              label: args.title || args.summary || args.question || positionalArgs[0] || 'Expand details',
              children: <div className="text-sm whitespace-pre-wrap">{body.trim() || args.content || '—'}</div>
            }
          ];
    return (
      <Collapse
        size="small"
        defaultActiveKey={args.open === 'true' ? ['0'] : undefined}
        items={items}
      />
    );
  }

  // 5. Card / Feature / CTA / Hero / Banner / Testimonial
  if (['card', 'feature', 'cta', 'hero', 'banner', 'testimonial'].includes(lower)) {
    const imgUrl = resolveMediaPreviewUrl(args.image || args.src || args.cover, availableMedia);
    const title = args.title || args.heading || positionalArgs[0] || name;
    const subtitle = args.subtitle || args.tag || args.badge || args.author;
    const ctaText = args.cta || args.button || args.buttonText || args.label;
    const ctaHref = args.href || args.url || args.link;

    return (
      <Card
        size="small"
        cover={
          imgUrl ? (
            <img
              src={imgUrl}
              alt={title}
              className="max-h-48 w-full object-cover"
            />
          ) : undefined
        }
        title={
          <div className="flex items-center justify-between gap-2">
            <span>{title}</span>
            {subtitle && (
              <Tag variant="filled" color="blue" style={{ margin: 0, fontSize: 10 }}>
                {subtitle}
              </Tag>
            )}
          </div>
        }
        extra={
          ctaText ? (
            <Button
              size="small"
              type="primary"
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
              href={ctaHref || undefined}
              target={ctaHref ? '_blank' : undefined}
            >
              {ctaText}
            </Button>
          ) : undefined
        }
      >
        {(body.trim() || args.description || args.text) ? (
          <Paragraph style={{ marginBottom: 0, fontSize: 13, whiteSpace: 'pre-wrap' }}>
            {body.trim() || args.description || args.text}
          </Paragraph>
        ) : (
          <Text type="secondary" style={{ fontSize: 12 }}>
            No description text yet.
          </Text>
        )}
      </Card>
    );
  }

  // 6. Button / Btn
  if (lower === 'button' || lower === 'btn') {
    const label = args.label || args.text || body.trim() || positionalArgs[0] || 'Click here';
    const href = args.href || args.url || args.link || positionalArgs[1];
    const variant = (args.type || args.variant || 'primary').toLowerCase();
    return (
      <div className="py-1">
        <Button
          type={variant === 'default' || variant === 'secondary' ? 'default' : 'primary'}
          danger={variant === 'danger'}
          href={href || undefined}
          target={href ? '_blank' : undefined}
        >
          {label}
        </Button>
      </div>
    );
  }

  // 7. Figure / Image / Img
  if (lower === 'figure' || lower === 'image' || lower === 'img') {
    const rawSrc = args.src || args.image || args.url || positionalArgs[0];
    const imgUrl = resolveMediaPreviewUrl(rawSrc, availableMedia);
    const caption = args.caption || args.title || body.trim();
    return (
      <figure className="m-0 flex flex-col items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 p-2 bg-slate-50/70 dark:bg-slate-900/40">
        {imgUrl ? (
          <Image
            src={imgUrl}
            alt={args.alt || caption || 'Figure'}
            style={{ maxHeight: 260, objectFit: 'contain', borderRadius: 6 }}
            preview={false}
          />
        ) : (
          <div className="py-6 flex flex-col items-center gap-1 text-slate-400">
            <PictureOutlined className="text-xl" />
            <span className="text-xs">No image selected</span>
          </div>
        )}
        {caption && (
          <figcaption className="text-xs text-slate-500 dark:text-slate-400 text-center">
            {caption}
          </figcaption>
        )}
      </figure>
    );
  }

  // 8. Stat / Metric / KPI
  if (lower === 'stat' || lower === 'metric' || lower === 'kpi') {
    return (
      <Card size="small" className="max-w-xs">
        <Statistic
          title={args.label || args.title || positionalArgs[0] || 'Metric'}
          value={args.value || positionalArgs[1] || body.trim() || '0'}
          prefix={args.prefix}
          suffix={args.suffix || args.unit}
        />
      </Card>
    );
  }

  // 9. Hugo Data Embed (`{{< data file="team" key="members" >}}`)
  if (lower === 'data' || lower === 'hugo-data' || lower === 'dataset') {
    const fileRef = args.file || args.src || args.path || positionalArgs[0] || '';
    const keyPath = args.key || args.field || args.select || positionalArgs[1] || '';
    const matched = matchDataFile(dataFiles, fileRef);
    if (!matched) {
      return (
        <Alert
          type="warning"
          showIcon
          icon={<DatabaseOutlined />}
          title={`Hugo data file not found: ${fileRef || '(none)'}`}
          description="Pick an existing file in data/ or switch to Edit to adjust the file parameter."
        />
      );
    }

    const value = lookupNestedKey(matched.parsed, keyPath);
    if (value === undefined) {
      return (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={`Key "${keyPath}" not found in ${matched.path}`}
        />
      );
    }

    const header = (
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <DatabaseOutlined className="text-blue-500" />
          <span className="font-mono">{matched.path}</span>
          {keyPath && (
            <Tag variant="filled" color="cyan" style={{ margin: 0, fontSize: 10 }}>
              .{keyPath}
            </Tag>
          )}
        </span>
        <Tag variant="filled" style={{ margin: 0, fontSize: 10 }}>
          {matched.format.toUpperCase()}
        </Tag>
      </div>
    );

    if (Array.isArray(value)) {
      if (value.length === 0) {
        return (
          <Card size="small" title={header}>
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Empty list" />
          </Card>
        );
      }
      if (typeof value[0] === 'object' && value[0] !== null) {
        const keys = Array.from(
          new Set(value.flatMap((row) => (row && typeof row === 'object' ? Object.keys(row) : [])))
        ).slice(0, 6);
        const columns = keys.map((k) => ({
          title: k,
          dataIndex: k,
          key: k,
          ellipsis: true,
          render: (v: any) =>
            typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—')
        }));
        const dataSource = value.slice(0, 12).map((row, idx) => ({ key: idx, ...row }));
        return (
          <Card size="small" title={header} styles={{ body: { padding: 0 } }}>
            <Table
              size="small"
              columns={columns}
              dataSource={dataSource}
              pagination={false}
              scroll={{ x: 'max-content' }}
            />
          </Card>
        );
      }
      return (
        <Card size="small" title={header}>
          <div className="flex flex-wrap gap-1.5">
            {value.map((v, i) => (
              <Tag key={i} variant="filled" style={{ margin: 0 }}>
                {String(v)}
              </Tag>
            ))}
          </div>
        </Card>
      );
    }

    if (typeof value === 'object' && value !== null) {
      const entries = Object.entries(value).slice(0, 16);
      return (
        <Card size="small" title={header} styles={{ body: { padding: 8 } }}>
          <Descriptions size="small" column={1} bordered>
            {entries.map(([k, v]) => (
              <Descriptions.Item key={k} label={<span className="font-mono text-[11px]">{k}</span>}>
                <span className="text-xs break-words">
                  {typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—')}
                </span>
              </Descriptions.Item>
            ))}
          </Descriptions>
        </Card>
      );
    }

    return (
      <Card size="small" title={header}>
        <Text className="text-sm font-medium">{String(value)}</Text>
      </Card>
    );
  }

  // 10. Generic fallback — clean Descriptions card
  const entries = Object.entries(args);
  return (
    <Card size="small">
      {entries.length > 0 && (
        <Descriptions size="small" column={{ xs: 1, sm: 2 }} bordered={entries.length > 1}>
          {entries.map(([k, v]) => (
            <Descriptions.Item key={k} label={k}>
              <span className="text-xs break-words">{String(v)}</span>
            </Descriptions.Item>
          ))}
        </Descriptions>
      )}
      {body.trim() && (
        <div className={`${entries.length > 0 ? 'mt-2' : ''} text-xs whitespace-pre-wrap text-slate-600 dark:text-slate-300`}>
          {body.trim()}
        </div>
      )}
      {entries.length === 0 && !body.trim() && (
        <Text type="secondary" style={{ fontSize: 12 }}>
          No parameters configured.
        </Text>
      )}
    </Card>
  );
};
