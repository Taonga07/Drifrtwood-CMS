import { createContext, useContext, useState } from 'react'
import {
  Breadcrumb,
  Button,
  Card,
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
  if (field.type === 'number') return <InputNumber {...props} />
  if (field.type === 'list') return <Select mode="tags" {...props} />
  return field.type === 'text' ? <Input.TextArea autoSize {...props} /> : <Input {...props} />
}

function Block({ source, nodeKey }) {
  const [editor] = useLexicalComposerContext()
  const schemas = useContext(Schemas)
  const [root] = useState(() => ({ kids: parse(source) }))
  const [trail, setTrail] = useState(null) // path of nested nodes while the drawer is open
  const [, redraw] = useState(0)
  const top = root.kids[0]
  const save = () => {
    redraw((n) => n + 1)
    editor.update(() => {
      $getNodeByKey(nodeKey).getWritable().source = print(root.kids[0])
    })
  }
  // tables, rules and HTML have no visual form, so edit them as text
  if (typeof top === 'string')
    return (
      <Input.TextArea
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

  return (
    <Card
      size="small"
      title={top.name}
      extra={editor.isEditable() && <Button onClick={() => setTrail([top])}>Edit</Button>}
    >
      {Object.entries(params(top))
        .map(([k, v]) => `${k}: ${v}`)
        .join(', ')}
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
              <>
                <List
                  size="small"
                  dataSource={node.kids}
                  renderItem={(kid, i) => (
                    <List.Item
                      actions={[
                        <a
                          onClick={() => {
                            node.kids.splice(i, 1)
                            save()
                          }}
                        >
                          Remove
                        </a>,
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
                        <Button type="link" onClick={() => setTrail([...trail, kid])}>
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
                  <Button>Add inside</Button>
                </Dropdown>
              </>
            )}
          </>
        )}
      </Drawer>
    </Card>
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
