import { createContext, useContext, useState } from 'react'
import {
  Breadcrumb,
  Button,
  Drawer,
  Dropdown,
  Form,
  Input,
  InputNumber,
  List,
  Select,
  Switch,
} from 'antd'
import { $getNodeByKey, DecoratorNode } from 'lexical'
import { useLexicalComposerContext } from '@lexical/react/LexicalComposerContext'
import { create, params, parse, print, setParams } from './shortcodes'

export const Schemas = createContext({})

export function Field({ field, ...props }) {
  if (field.type === 'boolean') return <Switch {...props} checked={String(props.value) === 'true'} />
  if (field.type === 'select')
    return <Select {...props} options={field.options?.map((value) => ({ value }))} />
  if (field.type === 'number') return <InputNumber {...props} style={{ width: '100%' }} />
  if (field.type === 'list') return <Select mode="tags" {...props} />
  return field.type === 'text' ? <Input.TextArea autoSize={{ minRows: 2 }} {...props} /> : <Input {...props} />
}

function Block({ source, nodeKey }) {
  const [editor] = useLexicalComposerContext()
  const schemas = useContext(Schemas)
  const [root] = useState(() => ({ kids: parse(source) }))
  const [trail, setTrail] = useState(null)
  const [, redraw] = useState(0)
  const top = root.kids[0]
  const save = () => {
    redraw((n) => n + 1)
    editor.update(() => {
      $getNodeByKey(nodeKey).getWritable().source = print(root.kids[0])
    })
  }
  if (typeof top === 'string')
    return (
      <Input.TextArea
        className="block-raw"
        autoSize
        defaultValue={source}
        readOnly={!editor.isEditable()}
        onChange={(e) => {
          root.kids = [e.target.value]
          save()
        }}
      />
    )

  const node = trail?.at(-1)
  const known = schemas[node?.name]?.params || []
  const fields = node
    ? [
        ...known,
        ...Object.keys(params(node))
          .filter((k) => !known.some((f) => f.key === k))
          .map((key) => ({ key })),
      ]
    : []
  const summary = Object.entries(params(top))
    .map(([k, v]) => `${k}: ${v}`)
    .join(' · ')

  return (
    <div className="block-card">
      <div style={{ minWidth: 0 }}>
        <div className="block-name">{top.name}</div>
        {summary && <div className="block-meta">{summary}</div>}
      </div>
      {editor.isEditable() && (
        <Button size="small" onClick={() => setTrail([top])}>
          Edit
        </Button>
      )}
      <Drawer
        open={!!trail}
        onClose={() => setTrail(null)}
        title={
          node && (
            <Breadcrumb
              items={trail.map((n, i) => ({
                title: <a onClick={() => setTrail(trail.slice(0, i + 1))}>{n.name}</a>,
              }))}
            />
          )
        }
      >
        {node && (
          <>
            <Form
              key={trail.length + node.name}
              layout="vertical"
              initialValues={params(node)}
              onValuesChange={(_, values) => {
                setParams(node, { ...params(node), ...values })
                save()
              }}
            >
              {fields.map((f) => (
                <Form.Item key={f.key} name={f.key} label={f.label || f.key}>
                  <Field field={f} />
                </Form.Item>
              ))}
            </Form>
            {node.close && (
              <div className="nested-fields">
                <div className="nested-label">Contents</div>
                <List
                  size="small"
                  dataSource={node.kids}
                  renderItem={(kid, i) => (
                    <List.Item
                      style={{ paddingInline: 0 }}
                      actions={[
                        <button
                          type="button"
                          className="remove-link"
                          onClick={() => {
                            node.kids.splice(i, 1)
                            save()
                          }}
                        >
                          Remove
                        </button>,
                      ]}
                    >
                      {typeof kid === 'string' ? (
                        <Input.TextArea
                          autoSize
                          value={kid}
                          onChange={(e) => {
                            node.kids[i] = e.target.value
                            save()
                          }}
                        />
                      ) : (
                        <Button type="link" style={{ padding: 0 }} onClick={() => setTrail([...trail, kid])}>
                          {kid.name}
                        </Button>
                      )}
                    </List.Item>
                  )}
                />
                <Dropdown
                  menu={{
                    items: [
                      { key: '', label: 'Text' },
                      ...Object.keys(schemas).map((key) => ({ key, label: key })),
                    ],
                    onClick: ({ key }) => {
                      node.kids.push('\n', key ? create(key, schemas[key]) : 'Text', '\n')
                      save()
                    },
                  }}
                >
                  <Button style={{ marginTop: 12 }}>Add inside</Button>
                </Dropdown>
              </div>
            )}
          </>
        )}
      </Drawer>
    </div>
  )
}

export class BlockNode extends DecoratorNode {
  static getType() {
    return 'block'
  }
  static clone(n) {
    return new BlockNode(n.source, n.__key)
  }
  static importJSON(json) {
    return new BlockNode(json.source)
  }
  constructor(source, key) {
    super(key)
    this.source = source
  }
  exportJSON() {
    return { type: 'block', version: 1, source: this.source }
  }
  createDOM() {
    return document.createElement('div')
  }
  updateDOM() {
    return false
  }
  decorate() {
    return <Block source={this.source} nodeKey={this.getKey()} />
  }
}
