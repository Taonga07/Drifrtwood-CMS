import { useEffect, useState } from 'react'
import { AutoComplete, Button, Modal } from 'antd'
import { go } from './shared'

// Ctrl+K (or ⌘K) jumps to any file
export default function QuickOpen({ paths }: { paths: string[] }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        setOpen(true)
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [])
  return (
    <>
      <Button type="text" className="header-btn" onClick={() => setOpen(true)}>
        Search
      </Button>
      <Modal open={open} onCancel={() => setOpen(false)} footer={null} title="Open file" destroyOnHidden>
        <AutoComplete
          autoFocus
          defaultOpen
          style={{ width: '100%' }}
          placeholder="Type part of a path"
          options={paths.map((value) => ({ value }))}
          showSearch={{ filterOption: (input, o) => o.value.toLowerCase().includes(input.toLowerCase()) }}
          onSelect={(path: string) => {
            setOpen(false)
            go('edit/' + encodeURIComponent(path))
          }}
        />
      </Modal>
    </>
  )
}
