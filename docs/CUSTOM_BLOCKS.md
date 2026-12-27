# Registering Custom Container Block Schemas

The editor uses a declarative Algebraic Data Type (ADT) schema registry (`src/hugo.ts`). Any new container block registered via `registerBlockSchema(...)` is automatically available in:

1. The `/` slash command menu and left `+` block inserter.
2. The recursive depth-tracking Hugo shortcode parser (`src/hugo.ts`).
3. The indented Hugo shortcode serializer (`src/hugo.ts`).
4. Real-time inline regex validation and export gating (`src/blocks.tsx` and `src/editor.tsx`).

No changes to `src/editor.tsx` or `src/blocks.tsx` are required.

---

## 1. Registering a `nested-shortcodes` Container

Use `bodyFormat.kind = 'nested-shortcodes'` when a parent Hugo shortcode wraps repeating child shortcodes:

```ts
import { registerBlockSchema } from '../src/hugo';

registerBlockSchema({
  type: 'accordion',
  shortcodeName: 'accordion',
  label: 'Accordion',
  icon: 'container',
  category: 'Custom',
  description: 'Collapsible FAQ panels compiled as nested {{< panel >}} shortcodes.',
  selfClosing: false,
  delimiter: '<',
  bodyFormat: {
    kind: 'nested-shortcodes',
    childShortcode: 'panel',
    indent: '  '
  },
  fields: [
    {
      key: 'id',
      label: 'Accordion ID',
      type: 'string',
      validation: {
        required: true,
        pattern: '^[a-z0-9-]+$',
        patternMessage: 'Lowercase letters, numbers, and hyphens only.'
      }
    }
  ],
  childFields: [
    {
      key: 'title',
      label: 'Panel title',
      type: 'string',
      validation: {
        required: true,
        pattern: '^[^"\\n]{1,80}$',
        patternMessage: 'Title must be 1–80 characters without quotes.'
      }
    }
  ],
  defaults: {
    props: { id: 'faq-main' },
    items: [
      { id: 'panel-1', fields: { title: 'First question' }, body: 'Write the answer here.' }
    ]
  }
});
```

Compiled Hugo output:

```markdown
{{< accordion id="faq-main" >}}
  {{< panel title="First question" >}}
    Write the answer here.
  {{< /panel >}}
{{< /accordion >}}
```

---

## 2. Registering an `indented-sections` Container

Use `bodyFormat.kind = 'indented-sections'` when a parent shortcode stores repeating subsections as indented Markdown headings:

```ts
import { registerBlockSchema } from '../src/hugo';

registerBlockSchema({
  type: 'timeline',
  shortcodeName: 'timeline',
  label: 'Timeline',
  icon: 'container',
  category: 'Custom',
  description: 'Chronological milestones compiled as indented Markdown subsections.',
  selfClosing: false,
  delimiter: '<',
  bodyFormat: {
    kind: 'indented-sections',
    sectionPrefix: '### ',
    indent: '  '
  },
  fields: [
    {
      key: 'title',
      label: 'Timeline title',
      type: 'string',
      validation: { required: true, minLength: 2 }
    }
  ],
  childFields: [
    {
      key: 'title',
      label: 'Milestone heading',
      type: 'string',
      validation: { required: true }
    }
  ],
  defaults: {
    props: { title: 'Project Roadmap' },
    items: [
      { id: 'm1', fields: { title: 'Q1 — Kickoff' }, body: 'Finalize architecture and schemas.' },
      { id: 'm2', fields: { title: 'Q2 — Launch' }, body: 'Publish documentation and starter kit.' }
    ]
  }
});
```

Compiled Hugo output:

```markdown
{{< timeline title="Project Roadmap" >}}
### Q1 — Kickoff
  Finalize architecture and schemas.

### Q2 — Launch
  Publish documentation and starter kit.
{{< /timeline >}}
```

---

## 3. Built-in Interactive Container Blocks

All three built-in interactive blocks support switching live between `nested-shortcodes` and `indented-sections`:

| Block | Shortcode | Child Tag |
|-------|-----------|-----------|
| **Tabs** | `{{< tabs >}}` | `{{< tab title="..." >}}` |
| **Slides / Carousel** | `{{< slides >}}` | `{{< slide title="..." image="..." caption="..." >}}` |
| **Multiple-Choice Quiz** | `{{< quiz id="..." question="..." >}}` | `{{< option id="..." correct="true" score="10" >}}` |

You can also register, inspect, or remove custom schemas at runtime in **Schema Studio → Block Containers (ADT)** (`src/workspace.tsx`).
