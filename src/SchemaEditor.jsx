import { useState } from 'react'
import { Button, Card, Form, Input, Select, Space, Switch, Tabs, message } from 'antd'
import { infer } from './infer'

const TYPES = ['string', 'text', 'number', 'boolean', 'date', 'list', 'select'].map((value) => ({ value }))

const toForm = (s) => ({ ...s, shortcodes: Object.entries(s.shortcodeSchemas || {}).map(([name, v]) => ({ ...v, name })) })
const fromForm = ({ shortcodes = [], ...s }) => ({
  ...s,
  shortcodeSchemas: Object.fromEntries(shortcodes.filter((c) => c?.name).map(({ name, ...v }) => [name, v])),
})

function Rows({ name, addLabel, children }) {
  return (
    <Form.List name={name}>
      {(rows, { add, remove }) => (
        <>
          {rows.map((row) => (
            <Card size="small" key={row.key} extra={<a onClick={() => remove(row.name)}>Remove</a>}>
              {children(row.name)}
            </Card>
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

const Fields = ({ name }) => (
  <Rows name={name} addLabel="Add field">
    {(i) => (
      <Space wrap>
        <Item name={[i, 'key']} label="Key" />
        <Item name={[i, 'label']} label="Label" />
        <Item name={[i, 'type']} label="Type">
          <Select options={TYPES} style={{ width: 110 }} />
        </Item>
        <Item name={[i, 'options']} label="Options (select)">
          <Select mode="tags" style={{ minWidth: 160 }} />
        </Item>
      </Space>
    )}
  </Rows>
)

export default function SchemaEditor({ schema, files, read, onSave }) {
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
    <Rows name="collections" addLabel="Add collection">
      {(i) => (
        <>
          <Space wrap>
            <Item name={[i, 'id']} label="ID" />
            <Item name={[i, 'label']} label="Label" />
            <Item name={[i, 'pathPrefix']} label="Folder" />
            <Item name={[i, 'visible']} label="In sidebar" valuePropName="checked" initialValue={true}>
              <Switch />
            </Item>
          </Space>
          <Fields name={[i, 'fields']} />
        </>
      )}
    </Rows>
  )
  const shortcodes = (
    <Rows name="shortcodes" addLabel="Add shortcode">
      {(i) => (
        <>
          <Space wrap>
            <Item name={[i, 'name']} label="Name" />
            <Item name={[i, 'selfClosing']} label="Self-closing" valuePropName="checked">
              <Switch />
            </Item>
          </Space>
          <Fields name={[i, 'params']} />
        </>
      )}
    </Rows>
  )
  const widgets = (
    <Rows name="dashboardWidgets" addLabel="Add widget">
      {(i) => (
        <Space wrap>
          <Item name={[i, 'title']} label="Title" />
          <Item name={[i, 'collectionId']} label="Collection ID" />
        </Space>
      )}
    </Rows>
  )
  return (
    <Form form={form} layout="vertical" initialValues={toForm(structuredClone(schema))}>
      <Space>
        <Button onClick={detect} loading={busy}>Infer from repo</Button>
        <Button type="primary" onClick={() => onSave(current())}>Save</Button>
      </Space>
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
