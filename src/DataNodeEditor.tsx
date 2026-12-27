import { useState } from 'react'
import { Button, Input, InputNumber, Select, Switch } from 'antd'

export const NEW_TYPE_VALUES: Record<string, any> = {
  string: '',
  number: 0,
  boolean: false,
  array: [],
  object: {},
}

export function cloneShape(val: any): any {
  if (Array.isArray(val)) return []
  if (val && typeof val === 'object')
    return Object.fromEntries(Object.entries(val).map(([k, v]) => [k, cloneShape(v)]))
  if (typeof val === 'number') return 0
  if (typeof val === 'boolean') return false
  return ''
}

export function DataNodeEditor({
  value,
  onChange,
  readOnly,
  depth = 0,
}: {
  value: any
  onChange: (next: any) => void
  readOnly?: boolean
  depth?: number
}) {
  const [newKey, setNewKey] = useState('')
  const [newType, setNewType] = useState('string')

  if (Array.isArray(value)) {
    const move = (i: number, dir: -1 | 1) => {
      const j = i + dir
      if (j < 0 || j >= value.length) return
      const next = [...value]
      ;[next[i], next[j]] = [next[j], next[i]]
      onChange(next)
    }
    const addItem = (kind: string) => {
      const sample = value.length ? cloneShape(value[value.length - 1]) : NEW_TYPE_VALUES[kind]
      onChange([...value, kind === 'clone' ? sample : NEW_TYPE_VALUES[kind]])
    }
    return (
      <div className="data-branch">
        {value.map((item, i) => {
          const isComplex = item !== null && typeof item === 'object'
          return (
            <div className="data-item" key={i}>
              <div className="data-item-head">
                <span className="mono muted">[{i}]</span>
                {!isComplex && (
                  <div className="data-prim">
                    <DataNodeEditor
                      value={item}
                      readOnly={readOnly}
                      depth={depth + 1}
                      onChange={(nextVal) => {
                        const next = [...value]
                        next[i] = nextVal
                        onChange(next)
                      }}
                    />
                  </div>
                )}
                {!readOnly && (
                  <div className="block-actions">
                    <Button type="text" size="small" disabled={i === 0} onClick={() => move(i, -1)}>
                      ↑
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      disabled={i === value.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      ↓
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      onClick={() =>
                        onChange([...value.slice(0, i + 1), structuredClone(item), ...value.slice(i + 1)])
                      }
                    >
                      ⧉
                    </Button>
                    <Button
                      type="text"
                      size="small"
                      danger
                      onClick={() => onChange(value.filter((_, idx) => idx !== i))}
                    >
                      ×
                    </Button>
                  </div>
                )}
              </div>
              {isComplex && (
                <div className="data-nested">
                  <DataNodeEditor
                    value={item}
                    readOnly={readOnly}
                    depth={depth + 1}
                    onChange={(nextVal) => {
                      const next = [...value]
                      next[i] = nextVal
                      onChange(next)
                    }}
                  />
                </div>
              )}
            </div>
          )
        })}
        {!readOnly && (
          <div className="toolbar-row" style={{ marginTop: 6 }}>
            {value.length > 0 && (
              <Button size="small" onClick={() => addItem('clone')}>
                + Add item
              </Button>
            )}
            <Select
              size="small"
              value={newType}
              onChange={setNewType}
              style={{ width: 100 }}
              options={Object.keys(NEW_TYPE_VALUES).map((k) => ({ value: k, label: k }))}
            />
            <Button size="small" onClick={() => addItem(newType)}>
              + Add {newType}
            </Button>
          </div>
        )}
      </div>
    )
  }

  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, any>)
    const addKey = () => {
      const k = newKey.trim()
      if (!k || k in value) return
      onChange({ ...value, [k]: structuredClone(NEW_TYPE_VALUES[newType]) })
      setNewKey('')
    }
    const renameKey = (oldKey: string, nextKey: string) => {
      const clean = nextKey.trim()
      if (!clean || clean === oldKey || clean in value) return
      const next: Record<string, any> = {}
      for (const [k, v] of entries) next[k === oldKey ? clean : k] = v
      onChange(next)
    }
    return (
      <div className={depth === 0 ? 'data-root' : 'data-branch'}>
        {entries.map(([k, v]) => {
          const isComplex = v !== null && typeof v === 'object'
          return (
            <div className={isComplex ? 'data-group' : 'data-row'} key={k}>
              <div className="data-key-wrap">
                {readOnly ? (
                  <span className="mono data-key">{k}</span>
                ) : (
                  <Input
                    className="mono data-key-input"
                    size="small"
                    defaultValue={k}
                    onBlur={(e) => renameKey(k, e.target.value)}
                    onPressEnter={(e) => renameKey(k, (e.target as HTMLInputElement).value)}
                  />
                )}
                {!isComplex && (
                  <div className="data-prim">
                    <DataNodeEditor
                      value={v}
                      readOnly={readOnly}
                      depth={depth + 1}
                      onChange={(nextVal) => onChange({ ...value, [k]: nextVal })}
                    />
                  </div>
                )}
                {!readOnly && (
                  <Button
                    type="text"
                    size="small"
                    danger
                    title={`Delete ${k}`}
                    onClick={() => {
                      const next = { ...value }
                      delete next[k]
                      onChange(next)
                    }}
                  >
                    ×
                  </Button>
                )}
              </div>
              {isComplex && (
                <div className="data-nested">
                  <DataNodeEditor
                    value={v}
                    readOnly={readOnly}
                    depth={depth + 1}
                    onChange={(nextVal) => onChange({ ...value, [k]: nextVal })}
                  />
                </div>
              )}
            </div>
          )
        })}
        {!readOnly && (
          <div className="data-add-row">
            <Input
              size="small"
              placeholder="New key name"
              value={newKey}
              onChange={(e) => setNewKey(e.target.value)}
              onPressEnter={addKey}
              style={{ width: 170 }}
            />
            <Select
              size="small"
              value={newType}
              onChange={setNewType}
              style={{ width: 100 }}
              options={Object.keys(NEW_TYPE_VALUES).map((k) => ({ value: k, label: k }))}
            />
            <Button size="small" disabled={!newKey.trim()} onClick={addKey}>
              + Add
            </Button>
          </div>
        )}
      </div>
    )
  }

  if (typeof value === 'boolean') {
    return <Switch size="small" disabled={readOnly} checked={value} onChange={onChange} />
  }
  if (typeof value === 'number') {
    return (
      <InputNumber
        size="small"
        disabled={readOnly}
        value={value}
        onChange={(v) => onChange(v ?? 0)}
        style={{ width: '100%' }}
      />
    )
  }
  if (typeof value === 'string' && value.includes('\n')) {
    return (
      <Input.TextArea
        size="small"
        autoSize={{ minRows: 2 }}
        disabled={readOnly}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    )
  }
  return (
    <Input
      size="small"
      disabled={readOnly}
      value={value == null ? '' : String(value)}
      placeholder={value === null ? 'null' : ''}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
