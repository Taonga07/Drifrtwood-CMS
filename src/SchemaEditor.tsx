import { useState } from 'react'
import { App, Button, Collapse, Form, Input, InputNumber, Select, Switch, Tabs } from 'antd'
import { infer } from './infer'
import { ANTD_COMPONENTS, type CmsConfig, type CmsThemeConfig, type FieldSchema } from './types'

const TYPES = ['string', 'text', 'number', 'boolean', 'date', 'list', 'select', 'color'].map((value) => ({
  value,
  label: value,
}))

const toForm = (s: CmsConfig) => ({
  ...s,
  collections: (s.collections || []).map((c) => ({
    ...c,
    visible: c.visible !== false,
    fields: (c.fields || []).map((f) => ({ ...f, type: f.type || 'string' })),
  })),
  shortcodes: Object.entries(s.shortcodeSchemas || {}).map(([name, v]) => ({
    ...v,
    name,
    params: (v.params || []).map((f) => ({ ...f, type: f.type || 'string' })),
  })),
})
const fromForm = ({ shortcodes = [], ...s }: any): CmsConfig => ({
  ...s,
  shortcodeSchemas: Object.fromEntries(
    shortcodes.filter((c: any) => c?.name).map(({ name, ...v }: any) => [name, v]),
  ),
})

function FieldRows({ name, label }: { name: (string | number)[]; label: string }) {
  return (
    <div className="nested-fields">
      <div className="nested-label">{label}</div>
      <Form.List name={name}>
        {(rows, { add, remove, move }) => (
          <>
            {rows.map((row, idx) => (
              <div className="field-card" key={row.key}>
                <div className="field-row">
                  <Form.Item name={[row.name, 'key']} label="Key">
                    <Input placeholder="e.g. title" />
                  </Form.Item>
                  <Form.Item name={[row.name, 'label']} label="Label">
                    <Input placeholder="Display label" />
                  </Form.Item>
                  <Form.Item name={[row.name, 'type']} label="Type">
                    <Select options={TYPES} />
                  </Form.Item>
                  <Form.Item name={[row.name, 'options']} label="Options (select)">
                    <Select mode="tags" placeholder="Add values" />
                  </Form.Item>
                  <div className="block-actions" style={{ paddingBottom: 4 }}>
                    <Button type="text" size="small" disabled={idx === 0} onClick={() => move(idx, idx - 1)}>
                      ↑
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      disabled={idx === rows.length - 1}
                      onClick={() => move(idx, idx + 1)}
                    >
                      ↓
                    </Button>
                    <button type="button" className="remove-link" onClick={() => remove(row.name)}>
                      Remove
                    </button>
                  </div>
                </div>
                <div className="field-extras">
                  <Form.Item name={[row.name, 'defaultValue']} label="Default">
                    <Input size="small" placeholder="Optional default" />
                  </Form.Item>
                  <Form.Item name={[row.name, 'pattern']} label="Validation regex">
                    <Input size="small" className="mono" placeholder="e.g. ^[a-z0-9-]+$" />
                  </Form.Item>
                  <Form.Item name={[row.name, 'required']} label="Required" valuePropName="checked">
                    <Switch size="small" />
                  </Form.Item>
                </div>
              </div>
            ))}
            <Button size="small" onClick={() => add({ type: 'string' } satisfies Partial<FieldSchema>)}>
              + Add field
            </Button>
          </>
        )}
      </Form.List>
    </div>
  )
}

function AntdThemeTab({
  themeCfg,
  onChange,
}: {
  themeCfg: CmsThemeConfig
  onChange: (next: CmsThemeConfig) => void
}) {
  const { message } = App.useApp()
  const [selected, setSelected] = useState<string>('Button')
  const [compDraft, setCompDraft] = useState(() => JSON.stringify(themeCfg.components?.Button || {}, null, 2))
  const [allJson, setAllJson] = useState(() => JSON.stringify(themeCfg.components || {}, null, 2))
  const token = themeCfg.token || {}
  const darkToken = themeCfg.darkToken || {}

  const setToken = (k: string, v: any, isDark = false) => {
    const key = isDark ? 'darkToken' : 'token'
    onChange({ ...themeCfg, [key]: { ...(themeCfg[key] || {}), [k]: v } })
  }

  const pickComp = (comp: string) => {
    setSelected(comp)
    setCompDraft(JSON.stringify((themeCfg.components as any)?.[comp] || {}, null, 2))
  }

  const applyComp = () => {
    try {
      const parsed = compDraft.trim() ? JSON.parse(compDraft) : {}
      const nextComps = { ...(themeCfg.components || {}), [selected]: parsed }
      if (!Object.keys(parsed).length) delete (nextComps as any)[selected]
      onChange({ ...themeCfg, components: nextComps })
      setAllJson(JSON.stringify(nextComps, null, 2))
      message.success(`Updated ${selected} tokens`)
    } catch (e: any) {
      message.error('Invalid JSON: ' + e.message)
    }
  }

  const applyAll = () => {
    try {
      const parsed = allJson.trim() ? JSON.parse(allJson) : {}
      onChange({ ...themeCfg, components: parsed })
      setCompDraft(JSON.stringify(parsed[selected] || {}, null, 2))
      message.success('Applied all component overrides')
    } catch (e: any) {
      message.error('Invalid JSON: ' + e.message)
    }
  }

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div className="schema-card">
        <div className="schema-card-head">
          <span>Global Ant Design tokens</span>
          <div className="toolbar-row">
            <label className="inline-switch">
              <span>Compact</span>
              <Switch
                size="small"
                checked={!!themeCfg.compact}
                onChange={(v) => onChange({ ...themeCfg, compact: v })}
              />
            </label>
            <label className="inline-switch">
              <span>Wireframe</span>
              <Switch
                size="small"
                checked={!!themeCfg.wireframe}
                onChange={(v) => onChange({ ...themeCfg, wireframe: v })}
              />
            </label>
          </div>
        </div>
        <div className="row-grid">
          <div className="sc-field">
            <span className="sc-field-label">Primary color (light)</span>
            <div className="color-input">
              <input
                type="color"
                value={String(token.colorPrimary || '#1f6f78')}
                onChange={(e) => setToken('colorPrimary', e.target.value)}
              />
              <Input
                value={String(token.colorPrimary || '')}
                placeholder="#1f6f78"
                onChange={(e) => setToken('colorPrimary', e.target.value)}
              />
            </div>
          </div>
          <div className="sc-field">
            <span className="sc-field-label">Primary color (dark)</span>
            <div className="color-input">
              <input
                type="color"
                value={String(darkToken.colorPrimary || '#2d9aa6')}
                onChange={(e) => setToken('colorPrimary', e.target.value, true)}
              />
              <Input
                value={String(darkToken.colorPrimary || '')}
                placeholder="#2d9aa6"
                onChange={(e) => setToken('colorPrimary', e.target.value, true)}
              />
            </div>
          </div>
          <div className="sc-field">
            <span className="sc-field-label">Border radius (px)</span>
            <InputNumber
              style={{ width: '100%' }}
              value={typeof token.borderRadius === 'number' ? token.borderRadius : 6}
              onChange={(v) => setToken('borderRadius', v ?? 6)}
            />
          </div>
          <div className="sc-field">
            <span className="sc-field-label">Base font size (px)</span>
            <InputNumber
              style={{ width: '100%' }}
              min={11}
              max={20}
              value={typeof token.fontSize === 'number' ? token.fontSize : 14}
              onChange={(v) => setToken('fontSize', v ?? 14)}
            />
          </div>
          <div className="sc-field">
            <span className="sc-field-label">Control height (px)</span>
            <InputNumber
              style={{ width: '100%' }}
              min={24}
              max={48}
              value={typeof token.controlHeight === 'number' ? token.controlHeight : 32}
              onChange={(v) => setToken('controlHeight', v ?? 32)}
            />
          </div>
          <div className="sc-field">
            <span className="sc-field-label">Font family</span>
            <Input
              value={String(token.fontFamily || '')}
              placeholder="Plus Jakarta Sans, system-ui"
              onChange={(e) => setToken('fontFamily', e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="schema-card">
        <div className="schema-card-head">
          <span>Component-level tokens</span>
          <Select
            showSearch
            value={selected}
            onChange={pickComp}
            style={{ width: 200 }}
            options={ANTD_COMPONENTS.map((c) => ({ value: c, label: c }))}
          />
        </div>
        <p className="page-sub" style={{ marginBottom: 10 }}>
          Configure any Ant Design token for <strong>{selected}</strong> (applied live to{' '}
          <code>ConfigProvider theme.components</code>).
        </p>
        <Input.TextArea
          className="raw-code"
          autoSize={{ minRows: 5 }}
          value={compDraft}
          onChange={(e) => setCompDraft(e.target.value)}
          placeholder={`{\n  "borderRadius": 8,\n  "controlHeight": 36\n}`}
        />
        <div className="toolbar-row" style={{ marginTop: 10 }}>
          <Button type="primary" size="small" onClick={applyComp}>
            Apply {selected}
          </Button>
          <Button size="small" onClick={() => setCompDraft('{}')}>
            Clear {selected}
          </Button>
        </div>
      </div>

      <div className="schema-card">
        <div className="schema-card-head">
          <span>All component overrides (JSON)</span>
          <Button size="small" onClick={applyAll}>
            Apply all
          </Button>
        </div>
        <Input.TextArea
          className="raw-code"
          autoSize={{ minRows: 6 }}
          value={allJson}
          onChange={(e) => setAllJson(e.target.value)}
        />
      </div>
    </div>
  )
}

export default function SchemaEditor({
  schema,
  files,
  read,
  onSave,
}: {
  schema: CmsConfig
  files: Record<string, string>
  read: (sha: string) => Promise<string>
  onSave: (schema: CmsConfig) => void
}) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [busy, setBusy] = useState(false)
  const [rawMode, setRawMode] = useState(false)
  const [rawJson, setRawJson] = useState('')
  const [themeCfg, setThemeCfg] = useState<CmsThemeConfig>(() => schema.theme || {})

  const current = (): CmsConfig => ({ ...fromForm(form.getFieldsValue(true)), theme: themeCfg })

  const detect = async () => {
    setBusy(true)
    try {
      const next = await infer(files, current(), read)
      form.setFieldsValue(toForm(next))
      message.success(
        `Inferred ${next.collections.length} collections and ${Object.keys(next.shortcodeSchemas).length} shortcodes.`,
      )
    } catch (e: any) {
      message.error(e.message)
    }
    setBusy(false)
  }

  const toggleRaw = () => {
    if (!rawMode) {
      setRawJson(JSON.stringify(current(), null, 2))
      setRawMode(true)
    } else {
      try {
        const parsed = JSON.parse(rawJson)
        form.setFieldsValue(toForm(parsed))
        setThemeCfg(parsed.theme || {})
        setRawMode(false)
      } catch (e: any) {
        message.error('Invalid JSON: ' + e.message)
      }
    }
  }

  const saveNow = () => {
    try {
      const payload = rawMode ? JSON.parse(rawJson) : current()
      onSave(payload)
    } catch (e: any) {
      message.error('Invalid JSON: ' + e.message)
    }
  }

  const collections = (
    <Form.List name="collections">
      {(rows, { add, remove, move }) => (
        <div style={{ display: 'grid', gap: 10 }}>
          <Collapse
            defaultActiveKey={rows.slice(0, 1).map((r) => String(r.key))}
            items={rows.map((row, idx) => {
              const col = form.getFieldValue(['collections', row.name]) || {}
              return {
                key: String(row.key),
                label: (
                  <div className="collapse-title">
                    <strong>{col.label || `Collection ${idx + 1}`}</strong>
                    <span className="muted mono">{col.pathPrefix || 'path'}</span>
                  </div>
                ),
                extra: (
                  <>
                    <button
                      type="button"
                      className="remove-link"
                      disabled={!idx}
                      onClick={(e) => {
                        e.stopPropagation()
                        move(idx, idx - 1)
                      }}
                    >
                      Move up
                    </button>
                    <button
                      type="button"
                      className="remove-link"
                      onClick={(e) => {
                        e.stopPropagation()
                        remove(row.name)
                      }}
                    >
                      Remove
                    </button>
                  </>
                ),
                children: (
                  <>
                    <div className="row-grid">
                      <Form.Item name={[row.name, 'id']} label="ID">
                        <Select
                          allowClear
                          options={(form.getFieldValue('collections') || []).map((c) => ({
                            value: c?.id,
                            label: c?.label,
                          }))}
                        />
                      </Form.Item>
                      <Form.Item name={[row.name, 'label']} label="Label">
                        <Input placeholder="Posts" />
                      </Form.Item>
                      <Form.Item name={[row.name, 'pathPrefix']} label="Folder path">
                        <Input className="mono" placeholder="content/posts" />
                      </Form.Item>
                      <Form.Item name={[row.name, 'visible']} label="In sidebar" valuePropName="checked">
                        <Switch />
                      </Form.Item>
                    </div>
                    <Form.Item name={[row.name, 'group']} label="Sidebar group">
                      <Input />
                    </Form.Item>
                    <FieldRows name={[row.name, 'fields']} label="Frontmatter fields" />
                  </>
                ),
              }
            })}
          />
          <div>
            <Button onClick={() => add({ visible: true, fields: [] })}>+ Add collection</Button>
          </div>
        </div>
      )}
    </Form.List>
  )

  const shortcodes = (
    <Form.List name="shortcodes">
      {(rows, { add, remove }) => (
        <div style={{ display: 'grid', gap: 10 }}>
          <Collapse
            defaultActiveKey={rows.slice(0, 1).map((r) => String(r.key))}
            items={rows.map((row, idx) => {
              const sc = form.getFieldValue(['shortcodes', row.name]) || {}
              return {
                key: String(row.key),
                label: (
                  <div className="collapse-title">
                    <strong className="mono">{sc.name || `shortcode-${idx + 1}`}</strong>
                    <span className="muted">
                      {sc.selfClosing === false ? 'Paired (nested children)' : 'Self-closing'}
                    </span>
                  </div>
                ),
                extra: (
                  <button
                    type="button"
                    className="remove-link"
                    onClick={(e) => {
                      e.stopPropagation()
                      remove(row.name)
                    }}
                  >
                    Remove
                  </button>
                ),
                children: (
                  <>
                    <div className="row-grid">
                      <Form.Item name={[row.name, 'name']} label="Shortcode name">
                        <Input className="mono" placeholder="callout" />
                      </Form.Item>
                      <Form.Item name={[row.name, 'description']} label="Description">
                        <Input placeholder="What this block renders" />
                      </Form.Item>
                      <Form.Item
                        name={[row.name, 'selfClosing']}
                        label="Self-closing"
                        valuePropName="checked"
                      >
                        <Switch />
                      </Form.Item>
                    </div>
                    <Form.Item name={[row.name, 'display']} label="Show children as">
                      <Select
                        allowClear
                        placeholder="list"
                        options={['list', 'tabs', 'collapse', 'steps', 'menu', 'segmented'].map((value) => ({
                          value,
                        }))}
                      />
                    </Form.Item>
                    <FieldRows name={[row.name, 'params']} label="Parameters" />
                  </>
                ),
              }
            })}
          />
          <div>
            <Button onClick={() => add({ selfClosing: true, params: [] })}>+ Add shortcode</Button>
          </div>
        </div>
      )}
    </Form.List>
  )

  const widgets = (
    <Form.List name="dashboardWidgets">
      {(rows, { add, remove }) => (
        <>
          {rows.map((row, idx) => (
            <div className="schema-card" key={row.key}>
              <div className="schema-card-head">
                <span>Widget {idx + 1}</span>
                <button type="button" className="remove-link" onClick={() => remove(row.name)}>
                  Remove
                </button>
              </div>
              <div className="row-grid">
                <Form.Item name={[row.name, 'title']} label="Title">
                  <Input />
                </Form.Item>
                <Form.Item name={[row.name, 'collectionId']} label="Collection ID (blank = pending changes)">
                  <Select
                    allowClear
                    options={(form.getFieldValue('collections') || []).map((c) => ({
                      value: c?.id,
                      label: c?.label,
                    }))}
                  />
                </Form.Item>
              </div>
            </div>
          ))}
          <Button onClick={() => add({})}>+ Add widget</Button>
        </>
      )}
    </Form.List>
  )

  const cmsConfig = (
    <div className="schema-card">
      <div className="schema-card-head">
        <span>CMS settings</span>
      </div>
      <div className="row-grid">
        <Form.Item name="siteName" label="Display name">
          <Input placeholder="My Hugo Site" />
        </Form.Item>
        <Form.Item name="contentPath" label="Content folder">
          <Input className="mono" placeholder="content" />
        </Form.Item>
        <Form.Item name="dataPath" label="Data folder">
          <Input className="mono" placeholder="data" />
        </Form.Item>
        <Form.Item name="layoutsPath" label="Layouts folder">
          <Input className="mono" placeholder="layouts" />
        </Form.Item>
        <Form.Item name="defaultFormat" label="Default frontmatter">
          <Select options={['yaml', 'toml', 'json'].map((v) => ({ value: v, label: v.toUpperCase() }))} />
        </Form.Item>
        <Form.Item name="defaultEditorMode" label="Default editor mode">
          <Select
            options={[
              { value: 'gui', label: 'GUI editor' },
              { value: 'raw', label: 'Raw file' },
            ]}
          />
        </Form.Item>
        <Form.Item name="autosave" label="Autosave drafts" valuePropName="checked">
          <Switch />
        </Form.Item>
      </div>
    </div>
  )

  return (
    <Form form={form} layout="vertical" initialValues={toForm(structuredClone(schema))}>
      <div className="page-head">
        <div>
          <h1>Schemas & Config</h1>
          <p className="page-sub">
            Configure collections, inline shortcodes, CMS behavior, and Ant Design components
          </p>
        </div>
        <div className="toolbar-row">
          <Button onClick={toggleRaw}>{rawMode ? 'Visual editor' : 'Raw JSON'}</Button>
          {!rawMode && (
            <Button onClick={detect} loading={busy}>
              Infer from repo
            </Button>
          )}
          <Button type="primary" onClick={saveNow}>
            Save
          </Button>
        </div>
      </div>
      {rawMode ? (
        <Input.TextArea
          className="raw-code"
          autoSize={{ minRows: 20 }}
          value={rawJson}
          onChange={(e) => setRawJson(e.target.value)}
        />
      ) : (
        <Tabs
          items={[
            { key: 'c', label: 'Collections', children: collections },
            { key: 's', label: 'Shortcodes', children: shortcodes },
            { key: 'w', label: 'Dashboard', children: widgets },
            { key: 'cms', label: 'CMS Config', children: cmsConfig },
            {
              key: 'theme',
              label: 'AntD Theme',
              children: <AntdThemeTab themeCfg={themeCfg} onChange={setThemeCfg} />,
            },
          ]}
        />
      )}
    </Form>
  )
}
