<script lang="ts">
  import { onMount } from 'svelte'
  import { Edra, createEditor } from '$lib/components/edra/shadcn/index.js'

  let {
    content,
    readOnly = false,
    onUpdate,
    onUploadImage,
  }: {
    content: string
    readOnly?: boolean
    onUpdate: (markdown: string) => void
    onUploadImage?: (file: File) => Promise<string>
  } = $props()

  let hydrated = false
  let lastEmitted = $state('')

  const editor = createEditor({
    onFileUpload: async (file: File) => {
      if (onUploadImage) return await onUploadImage(file)
      return URL.createObjectURL(file)
    },
    onUpdate: () => {
      if (!hydrated || !editor) return
      const md = editor.getMarkdown()
      lastEmitted = md
      onUpdate(md)
    },
  })

  onMount(() => {
    if (!editor) return
    editor.setEditable(!readOnly)
    const initial = content || ''
    lastEmitted = initial
    editor.commands.setContent(initial, { contentType: 'markdown', emitUpdate: false })
    hydrated = true
  })

  $effect(() => {
    if (!editor) return
    editor.setEditable(!readOnly)
  })

  $effect(() => {
    const incoming = content || ''
    if (!editor || !hydrated || incoming === lastEmitted) return
    lastEmitted = incoming
    editor.commands.setContent(incoming, { contentType: 'markdown', emitUpdate: false })
  })
</script>

{#snippet editorToolbar()}
  {#if !readOnly}
    <div class="edra-toolbar-wrap"><Edra.Toolbar /></div>
  {/if}
{/snippet}

{#snippet editorSurface()}
  <div class="edra-surface">
    {#if !readOnly}<Edra.BubbleMenu />{/if}
    {#if !readOnly}<Edra.DragHandle type="extended" />{/if}
    <Edra.Content />
  </div>
{/snippet}

<div class="edra-shell">
  {#if editor}
    <Edra {editor}>
      {@render editorToolbar()}
      {@render editorSurface()}
    </Edra>
  {:else}
    <div class="muted small" style="padding: 24px">Initializing rich-text editor...</div>
  {/if}
</div>
