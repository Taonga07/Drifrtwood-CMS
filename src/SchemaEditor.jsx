import { useState } from 'react'
import { App, Button, Form, Input, Select, Switch, Tabs } from 'antd'
import { infer } from './infer'

const TYPES = ['string', 'text', 'number', 'boolean', 'date', 'list', 'select'].map((value) => ({ value }))

const toForm = (s) => ({ ...s, shortcodes: Object.entries(s.shortcodeSchemas || {}).map(([name, v]) => ({ ...v, name })) })
const fromForm = ({ shortcodes = [], ...s }) => ({
  ...s,
  shortcodeSchemas: Object.fromEntries(shortcodes.filter((c) => c?.name).map(({ name, ...v }) => [name, v])),
})

function Rows({ name, title, addLabel, children }) {
  return (
    <Form.List name={name}>
      {(rows, { add, remove }) => (
        <>
          {rows.map((row, idx) => (
            <div className="schema-card" key={row.key}>
              <div className="schema-card-head">
                <span>
                  {title} {idx + 1}
                </span>
                <button type="button" className="remove-link" onClick={() => remove(row.name)}>
                  Remove
                </button>
              </div>
              {children(row.name)}
            </div>
          ))}
          <Button onClick={() => add({})}>{addLabel}</Button>
        </>
      )}
    </Form.List>
  )
}

const Item = ({ name, label, children = <Input />, ...rest }) => (
  <Form.Item name={name} label={label} {...rest}>
    {children}
  </Form.Item>
)

const Fields = ({ name, label }) => (
  <div className="nested-fields">
    <div className="nested-label">{label}</div>
    <Form.List name={name}>
      {(rows, { add, remove }) => (
        <>
          {rows.map((row) => (
            <div className="field-row" key={row.key}>
              <Item name={[row.name, 'key']} label="Key" />
              <Item name={[row.name, 'label']} label="Label" />
              <Item name={[row.name, 'type']} label="Type">
                <Select options={TYPES} />
              </Item>
              <Item name={[row.name, 'options']} label="Options">
                <Select mode="tags" placeholder="For select" />
              </Item>
              <button type="button" className="remove-link" onClick={() => remove(row.name)}>
                Remove
              </button>
            </div>
          ))}
          <Button size="small" onClick={() => add({ type: 'string' })} style={{ marginTop: 6 }}>
            Add field
          </Button>
        </>
      )}
    </Form.List>
  </div>
)

export default function SchemaEditor({ schema, files, read, onSave }) {
  const { message } = App.useApp()
  const [form] = Form.useForm()
  const [busy, setBusy] = useState(false)
  const current = () => fromForm(form.getFieldsValue(true))
  const detect = async () => {
    setBusy(true)
    try {
      form.setFieldsValue(toForm(await infer(files, current(), read)))
      message.success('Schemas inferred. Review, then save.')
    } catch (e) {
      message.error(e.message)
    }
    setBusy(false)
  }
  const collections = (
    <Rows name="collections" title="Collection" addLabel="Add collection">
      {(i) => (
        <>
          <div className="row-grid">
            <Item name={[i, 'id']} label="ID" />
            <Item name={[i, 'label']} label="Label" />
            <Item name={[i, 'pathPrefix']} label="Folder" />
            <Item name={[i, 'visible']} label="Show in sidebar" valuePropName="checked" initialValue={true}>
              <Switch />
            </Item>
          </div>
          <Fields name={[i, 'fields']} label="Frontmatter fields" />
        </>
      )}
    </Rows>
  )
  const shortcodes = (
    <Rows name="shortcodes" title="Shortcode" addLabel="Add shortcode">
      {(i) => (
        <>
          <div className="row-grid">
            <Item name={[i, 'name']} label="Name" />
            <Item name={[i, 'selfClosing']} label="Self-closing" valuePropName="checked">
              <Switch />
            </Item>
          </div>
          <Fields name={[i, 'params']} label="Parameters" />
        </>
      )}
    </Rows>
  )
  const widgets = (
    <Rows name="dashboardWidgets" title="Widget" addLabel="Add widget">
      {(i) => (
        <div className="row-grid">
          <Item name={[i, 'title']} label="Title" />
          <Item name={[i, 'collectionId']} label="Collection ID" />
        </div>
      )}
    </Rows>
  )
  return (
    <Form form={form} layout="vertical" initialValues={toForm(structuredClone(schema))}>
      <div className="page-head">
        <div>
          <h1>Schemas</h1>
          <p className="page-sub">Configure collections, shortcode fields, and dashboard cards</p>
        </div>
        <div className="toolbar-row">
          <Button onClick={detect} loading={busy}>
            Infer from repo
          </Button>
          <Button type="primary" onClick={() => onSave(current())}>
            Save
          </Button>
        </div>
      </div>
      <Tabs
        items={[
          { key: 'c', label: 'Collections', children: collections },
          { key: 's', label: 'Shortcodes', children: shortcodes },
          { key: 'w', label: 'Dashboard', children: widgets },
        ]}
      />
    </Form>
  )
}
