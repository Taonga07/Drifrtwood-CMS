import { createContext } from 'react'
import { Input, InputNumber, Select, Switch } from 'antd'
import { DataNodeEditor } from './DataNodeEditor'
import type { FieldSchema, ShortcodeSchema } from './types'

export const Schemas = createContext<Record<string, ShortcodeSchema>>({})

export function Field({
  field,
  value,
  onChange,
  disabled,
}: {
  field: FieldSchema
  value?: any
  onChange?: (val: any) => void
  disabled?: boolean
}) {
  if (field.type === 'boolean') {
    return (
      <Switch
        size="small"
        disabled={disabled}
        checked={value === true || String(value) === 'true'}
        onChange={(checked) => onChange?.(checked)}
      />
    )
  }
  if (field.type === 'select') {
    return (
      <Select
        disabled={disabled}
        value={value || undefined}
        allowClear
        placeholder={field.placeholder || 'Select'}
        options={(field.options || []).map((v) => ({ value: v, label: v }))}
        onChange={(v) => onChange?.(v ?? '')}
        style={{ width: '100%' }}
      />
    )
  }
  if (field.type === 'number') {
    return (
      <InputNumber
        disabled={disabled}
        value={value === '' || value == null ? null : Number(value)}
        placeholder={field.placeholder}
        onChange={(v) => onChange?.(v ?? '')}
        style={{ width: '100%' }}
      />
    )
  }
  if (field.type === 'list') {
    const raw = Array.isArray(value)
      ? value
      : typeof value === 'string' && value
        ? value.split(',').map((s) => s.trim())
        : []
    if (raw.some((v) => v !== null && typeof v === 'object')) {
      return <DataNodeEditor value={raw} readOnly={disabled} onChange={(v) => onChange?.(v)} />
    }
    const arr = [...new Set(raw.filter((v) => v != null && v !== '').map(String))]
    return (
      <Select
        mode="tags"
        disabled={disabled}
        value={arr}
        placeholder={field.placeholder || 'Add values'}
        onChange={(v) => onChange?.(v)}
        style={{ width: '100%' }}
      />
    )
  }
  if (field.type === 'color') {
    return (
      <div className="color-input">
        <input
          type="color"
          disabled={disabled}
          value={/^#[0-9a-fA-F]{6}$/.test(String(value || '')) ? String(value) : '#1f6f78'}
          onChange={(e) => onChange?.(e.target.value)}
        />
        <Input
          disabled={disabled}
          value={value ?? ''}
          placeholder="#1f6f78"
          onChange={(e) => onChange?.(e.target.value)}
        />
      </div>
    )
  }
  if (field.type === 'date') {
    return (
      <Input
        type="date"
        disabled={disabled}
        value={typeof value === 'string' ? value.slice(0, 10) : ''}
        onChange={(e) => onChange?.(e.target.value)}
      />
    )
  }
  if (field.type === 'text') {
    return (
      <Input.TextArea
        autoSize={{ minRows: 2 }}
        disabled={disabled}
        value={value ?? ''}
        placeholder={field.placeholder}
        onChange={(e) => onChange?.(e.target.value)}
      />
    )
  }
  return (
    <Input
      disabled={disabled}
      value={value ?? ''}
      placeholder={field.placeholder}
      onChange={(e) => onChange?.(e.target.value)}
    />
  )
}
