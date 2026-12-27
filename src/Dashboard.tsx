import { useState } from 'react'
import { Button, Empty, Input, Modal, Popconfirm, Table } from 'antd'
import { blob, diffLines } from './store'
import type { DraftBucket, RepoState } from './types'
import { go } from './shared'

export function Dashboard({
  repo,
  bucket,
  inCollection,
  setStaged,
  revert,
  submit,
  pull,
  pulling,
}: {
  repo: RepoState
  bucket: DraftBucket
  inCollection: (c: any) => string[]
  setStaged: (paths: string[]) => void
  revert: (paths: string[]) => void
  submit: (paths: string[], msg: string) => Promise<void>
  pull: () => void
  pulling: boolean
}) {
  const [msg, setMsg] = useState('')
  const [diffState, setDiffState] = useState<{ path: string; before: string; after: string } | null>(null)
  const changed = Object.keys(bucket.drafts).sort()
  const staged = bucket.staged.filter((p) => p in bucket.drafts)
  const conflicts = changed.filter(
    (p) => bucket.baseShas[p] !== undefined && (repo.files[p] ?? null) !== bucket.baseShas[p],
  )

  const openDiff = async (path: string) => {
    const before = repo.files[path] ? await blob(repo.site, repo.files[path]) : ''
    setDiffState({ path, before, after: bucket.drafts[path] })
  }

  const commitNow = () => {
    if (!staged.length || (!repo.local && !msg.trim())) return
    submit(staged, msg.trim() || 'Local save').then(() => setMsg(''))
  }

  return (
    <div className="container">
      <div className="page-head">
        <div>
          <h1>{repo.schema.siteName || 'Dashboard'}</h1>
          <p className="page-sub">
            {repo.local ? repo.site.replace(/^local:/, '') : repo.site} ·{' '}
            {repo.at ? `Viewing ${repo.at.slice(0, 7)}` : repo.branch}
            {conflicts.length > 0 ? ` · ${conflicts.length} conflict(s)` : ''}
          </p>
        </div>
        <Button onClick={pull} loading={pulling}>
          {repo.local ? 'Reload folder' : 'Pull from GitHub'}
        </Button>
      </div>

      <div className="stat-grid">
        {repo.schema.dashboardWidgets
          .filter((w) => !w.collectionId || repo.schema.collections.some((c) => c.id === w.collectionId))
          .map((w) => {
            const c = repo.schema.collections.find((c) => c.id === w.collectionId)
            return (
              <button
                key={w.title}
                type="button"
                className="stat-card"
                onClick={() => c && go('col/' + c.id)}
              >
                <div className="stat-label">{w.title}</div>
                <div className="stat-value">{c ? inCollection(c).length : changed.length}</div>
              </button>
            )
          })}
      </div>

      <div className="section-head">
        <h2>Pending changes</h2>
        <div className="toolbar-row">
          <span className="page-sub">
            {staged.length} staged · {changed.length} total
          </span>
          {changed.length > 0 && (
            <>
              <Button size="small" onClick={() => setStaged(staged.length === changed.length ? [] : changed)}>
                {staged.length === changed.length ? 'Unstage all' : 'Stage all'}
              </Button>
              {staged.length > 0 && (
                <Popconfirm
                  title={`Revert ${staged.length} staged file(s) to ${repo.local ? 'folder' : 'GitHub'} version?`}
                  onConfirm={() => revert(staged)}
                >
                  <Button size="small" danger>
                    Revert staged ({staged.length})
                  </Button>
                </Popconfirm>
              )}
              <Popconfirm
                title={`Revert ALL local drafts to ${repo.local ? 'folder' : 'GitHub'} version?`}
                onConfirm={() => revert(changed)}
              >
                <Button size="small" type="text" danger>
                  Revert all
                </Button>
              </Popconfirm>
            </>
          )}
        </div>
      </div>

      <div className="panel">
        <Table
          rowKey="path"
          pagination={false}
          locale={{
            emptyText: (
              <Empty
                description={repo.local ? 'No unsaved changes' : 'Everything is synced with GitHub'}
                image={Empty.PRESENTED_IMAGE_SIMPLE}
              />
            ),
          }}
          dataSource={changed.map((path) => ({ path }))}
          rowSelection={{ selectedRowKeys: staged, onChange: (keys) => setStaged(keys as string[]) }}
          columns={[
            {
              title: 'File',
              dataIndex: 'path',
              render: (p: string) => {
                const isNew = !(p in repo.files)
                const isConflict = conflicts.includes(p)
                return (
                  <div className="finder-cell">
                    <a className="file-link" href={`#edit/${encodeURIComponent(p)}`}>
                      {p}
                    </a>
                    <div className="finder-meta">
                      {isNew ? 'new file' : 'modified'}
                      {staged.includes(p) ? ' · staged' : ' · unstaged'}
                      {isConflict ? ' · remote changed (conflict)' : ''}
                    </div>
                  </div>
                )
              },
            },
            {
              width: 210,
              align: 'right',
              render: (_, r: { path: string }) => (
                <div className="toolbar-row" style={{ justifyContent: 'flex-end', gap: 4 }}>
                  <Button size="small" type="text" onClick={() => openDiff(r.path)}>
                    Diff
                  </Button>
                  <Button size="small" type="text" href={`#raw/${encodeURIComponent(r.path)}`}>
                    Raw
                  </Button>
                  <Popconfirm
                    title={`Revert this draft to ${repo.local ? 'folder' : 'GitHub'} version?`}
                    onConfirm={() => revert([r.path])}
                  >
                    <Button size="small" type="text" danger>
                      Revert
                    </Button>
                  </Popconfirm>
                </div>
              ),
            },
          ]}
        />
      </div>

      {changed.length > 0 && (
        <div className="commit-bar">
          {!repo.local && (
            <Input
              placeholder="Describe your changes"
              value={msg}
              onChange={(e) => setMsg(e.target.value)}
              onPressEnter={commitNow}
            />
          )}
          <Button type="primary" disabled={!staged.length || (!repo.local && !msg.trim())} onClick={commitNow}>
            {repo.local
              ? repo.readonly
                ? `Download ${staged.length} staged`
                : `Write ${staged.length} staged to folder`
              : `Commit ${staged.length} staged`}
          </Button>
        </div>
      )}

      <Modal
        open={!!diffState}
        onCancel={() => setDiffState(null)}
        footer={null}
        width={760}
        title={diffState ? `Diff: ${diffState.path}` : ''}
      >
        {diffState && (
          <pre className="diff-view">
            {diffLines(diffState.before, diffState.after).map((l, i) => (
              <div key={i} className={`diff-${l.type}`}>
                {l.type === 'add' ? '+ ' : l.type === 'del' ? '- ' : '  '}
                {l.text}
              </div>
            ))}
          </pre>
        )}
      </Modal>
    </div>
  )
}
