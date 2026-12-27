import { InMemory, configureSingleSync, fs as zenfs } from '@zenfs/core';
import { createStore, del, get, set } from 'idb-keyval';
import {
  ConnectedWebsite,
  CreateWebsiteInput,
  HugoDataFile,
  HugoFile,
  HugoLayoutFile,
  HugoMediaItem,
  LocalChangeItem,
  SiteSchemaBundle
} from './types';
import {
  DRIFTWOOD_SCHEMA_PATH,
  classifyLayoutKind,
  createDefaultSiteSchema,
  getParentDir,
  isHugoConfigPath,
  normPath,
  parseDataFile,
  parseHugoFile,
  parseLayoutFile,
  slugify
} from './hugo';

const vfsStore = createStore('driftwood-vfs-db', 'workspaces');
const folderHandleStore = createStore('driftwood-handles-db', 'handles');

const TEXT_EXT_RE = /\.(md|markdown|yaml|yml|toml|json|html|htm|css|js|ts|txt|xml|svg)$/i;
const MEDIA_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif|ico)$/i;

export class ZenfsWorkspace {
  constructor() {
    this.reset();
  }

  private abs(path: string): string {
    const clean = normPath(path);
    return clean ? `/${clean}` : '/';
  }

  private reset() {
    configureSingleSync(InMemory);
  }

  loadSnapshot(entries: Record<string, string>) {
    this.reset();
    for (const [k, v] of Object.entries(entries)) {
      const p = normPath(k);
      if (p) this.writeFile(p, v);
    }
  }

  toSnapshotMap(): Map<string, string> {
    const out = new Map<string, string>();
    const walk = (dirAbs: string) => {
      let names: string[] = [];
      try {
        names = zenfs.readdirSync(dirAbs) as string[];
      } catch {
        return;
      }
      for (const name of names) {
        const full = dirAbs === '/' ? `/${name}` : `${dirAbs}/${name}`;
        let st;
        try {
          st = zenfs.statSync(full);
        } catch {
          continue;
        }
        if (st?.isDirectory()) {
          walk(full);
        } else if (st?.isFile()) {
          try {
            const clean = normPath(full);
            if (clean) out.set(clean, String(zenfs.readFileSync(full, 'utf8')));
          } catch {
            // Skip unreadable entry
          }
        }
      }
    };
    walk('/');
    return out;
  }

  toRecord(): Record<string, string> {
    const obj: Record<string, string> = {};
    for (const [k, v] of this.toSnapshotMap().entries()) obj[k] = v;
    return obj;
  }

  readFile(path: string): string | null {
    const a = this.abs(path);
    if (!zenfs.existsSync(a)) return null;
    try {
      return String(zenfs.readFileSync(a, 'utf8'));
    } catch {
      return null;
    }
  }

  writeFile(path: string, content: string) {
    const a = this.abs(path);
    const parent = getParentDir(path);
    if (parent) zenfs.mkdirSync(this.abs(parent), { recursive: true });
    zenfs.writeFileSync(a, content, 'utf8');
  }

  mkdir(dirPath: string) {
    const a = this.abs(dirPath);
    if (a !== '/') zenfs.mkdirSync(a, { recursive: true });
  }

  deleteFile(path: string) {
    const a = this.abs(path);
    if (zenfs.existsSync(a)) {
      zenfs.rmSync(a, { recursive: true, force: true });
    }
  }

  renamePath(oldPath: string, newPath: string) {
    const oldAbs = this.abs(oldPath);
    const newAbs = this.abs(newPath);
    if (!zenfs.existsSync(oldAbs) || oldAbs === newAbs) return;
    const parent = getParentDir(newPath);
    if (parent) zenfs.mkdirSync(this.abs(parent), { recursive: true });
    zenfs.renameSync(oldAbs, newAbs);
  }

  renameFolder(oldPrefix: string, newPrefix: string) {
    const oldClean = normPath(oldPrefix);
    const newClean = normPath(newPrefix);
    if (!oldClean || !newClean || oldClean === newClean) return;
    const snap = this.toSnapshotMap();
    const start = `${oldClean}/`;
    for (const [p, raw] of snap.entries()) {
      if (p.startsWith(start)) {
        const nextPath = `${newClean}/${p.slice(start.length)}`;
        this.deleteFile(p);
        this.writeFile(nextPath, raw);
      }
    }
  }

  deleteFolder(prefix: string) {
    const clean = normPath(prefix);
    if (!clean) return;
    const a = this.abs(clean);
    if (zenfs.existsSync(a)) {
      zenfs.rmSync(a, { recursive: true, force: true });
    }
  }
}

export interface PersistedWorkspaceData {
  working: Record<string, string>;
  baseline: Record<string, string>;
  media: HugoMediaItem[];
  savedAt: string;
}

export async function saveWorkspaceIdb(siteId: string, data: PersistedWorkspaceData): Promise<void> {
  try {
    await set(`ws:${siteId}`, data, vfsStore);
  } catch (e) {
    console.warn('Failed saving workspace to IndexedDB', e);
  }
}

export async function loadWorkspaceIdb(siteId: string): Promise<PersistedWorkspaceData | null> {
  try {
    return (await get<PersistedWorkspaceData>(`ws:${siteId}`, vfsStore)) || null;
  } catch {
    return null;
  }
}

export async function deleteWorkspaceIdb(siteId: string): Promise<void> {
  await del(`ws:${siteId}`, vfsStore).catch(() => undefined);
  await del(`handle:${siteId}`, folderHandleStore).catch(() => undefined);
}

/* File System Access API with cross-origin iframe fallback (webkitdirectory) */
export interface LocalFolderScanResult {
  folderName: string;
  handle?: FileSystemDirectoryHandle;
  files: Record<string, string>;
  media: HugoMediaItem[];
}

async function pickFolderViaFileInput(): Promise<LocalFolderScanResult | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    (input as any).webkitdirectory = true;
    input.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
    document.body.appendChild(input);

    let settled = false;
    const finish = (val: LocalFolderScanResult | null) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(val);
    };

    input.addEventListener('cancel', () => finish(null));
    input.addEventListener('change', async () => {
      try {
        const list = Array.from(input.files || []);
        if (list.length === 0) return finish(null);
        const firstRel = normPath((list[0] as any).webkitRelativePath || list[0].name);
        const folderName = firstRel.includes('/') ? firstRel.split('/')[0] : 'hugo-site';
        const files: Record<string, string> = {};
        const media: HugoMediaItem[] = [];

        const processOne = async (file: File) => {
          const rawRel = normPath((file as any).webkitRelativePath || file.name);
          const rel = rawRel.includes('/') ? rawRel.slice(rawRel.indexOf('/') + 1) : rawRel;
          const segs = rel.split('/');
          if (!rel || segs.some((s) => s === '.git' || s === 'node_modules' || s === 'public' || s === 'resources')) return;
          if (MEDIA_EXT_RE.test(file.name) && !rel.startsWith('layouts/') && file.size < 4_000_000) {
            const url = await readFileAsDataUrl(file);
            if (url) media.push({ name: file.name, path: rel, sha: `fs-${file.lastModified}`, size: file.size, url });
          }
          if (TEXT_EXT_RE.test(file.name) && file.size < 2_000_000) {
            const txt = await file.text().catch(() => null);
            if (txt !== null) files[rel] = txt;
          }
        };

        for (let i = 0; i < list.length; i += 25) {
          await Promise.all(list.slice(i, i + 25).map(processOne));
        }
        finish({ folderName, files, media });
      } catch {
        finish(null);
      }
    });

    input.click();
  });
}

export async function pickLocalFolderAndScan(): Promise<LocalFolderScanResult | null> {
  const isTopFrame = typeof window !== 'undefined' && window.self === window.top;
  if (!isTopFrame || !('showDirectoryPicker' in window)) {
    return pickFolderViaFileInput();
  }
  try {
    const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
    const scanned = await scanDirectoryHandle(handle);
    return { folderName: handle.name || 'hugo-site', handle, ...scanned };
  } catch (err: any) {
    if (err?.name === 'AbortError') return null;
    if (err?.name === 'SecurityError' || err?.name === 'NotAllowedError') {
      throw new Error('Browser blocked direct folder access in this frame. Open the app in its own tab or select files via folder upload.');
    }
    throw err;
  }
}

export async function saveDirectoryHandle(siteId: string, handle: FileSystemDirectoryHandle): Promise<void> {
  await set(`handle:${siteId}`, handle, folderHandleStore).catch(() => undefined);
}

export async function loadDirectoryHandle(siteId: string): Promise<FileSystemDirectoryHandle | null> {
  try {
    const h = await get<FileSystemDirectoryHandle>(`handle:${siteId}`, folderHandleStore);
    if (!h) return null;
    const perm = await (h as any).queryPermission?.({ mode: 'readwrite' });
    if (perm === 'granted') return h;
    const req = await (h as any).requestPermission?.({ mode: 'readwrite' });
    return req === 'granted' ? h : null;
  } catch {
    return null;
  }
}

export async function scanDirectoryHandle(
  root: FileSystemDirectoryHandle
): Promise<{ files: Record<string, string>; media: HugoMediaItem[] }> {
  const files: Record<string, string> = {};
  const media: HugoMediaItem[] = [];

  const walk = async (dir: FileSystemDirectoryHandle, prefix: string) => {
    for await (const [name, entry] of (dir as any).entries()) {
      if (name === '.git' || name === 'node_modules' || name === 'public' || name === 'resources') continue;
      const rel = prefix ? `${prefix}/${name}` : name;
      if (entry.kind === 'directory') {
        await walk(entry, rel);
      } else if (entry.kind === 'file') {
        const file: File = await entry.getFile();
        if (MEDIA_EXT_RE.test(name) && !rel.startsWith('layouts/') && file.size < 4_000_000) {
          const url = await readFileAsDataUrl(file);
          media.push({ name, path: rel, sha: `fs-${file.lastModified}`, size: file.size, url });
        }
        if (TEXT_EXT_RE.test(name) && file.size < 2_000_000) {
          files[rel] = await file.text();
        }
      }
    }
  };
  await walk(root, '');
  return { files, media };
}

export async function writePathsToDirectoryHandle(
  root: FileSystemDirectoryHandle,
  changes: Array<{ path: string; content: string | null }>
): Promise<void> {
  for (const ch of changes) {
    const parts = normPath(ch.path).split('/').filter(Boolean);
    if (parts.length === 0) continue;
    const fileName = parts.pop()!;
    let dir = root;
    for (const seg of parts) {
      dir = await dir.getDirectoryHandle(seg, { create: ch.content !== null });
    }
    if (ch.content === null) {
      await dir.removeEntry(fileName).catch(() => undefined);
    } else {
      const fh = await dir.getFileHandle(fileName, { create: true });
      const writable = await fh.createWritable();
      await writable.write(ch.content);
      await writable.close();
    }
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}

/* Snapshot Projection into Typed Hugo Domain Collections */
export function projectWorkspaceFromVolume(vol: ZenfsWorkspace): {
  files: HugoFile[];
  dataFiles: HugoDataFile[];
  layoutFiles: HugoLayoutFile[];
  configRaw: string;
  configPath: string;
  siteSchema: SiteSchemaBundle;
} {
  const snap = vol.toSnapshotMap();
  let configPath = 'hugo.toml';
  let configRaw = '';

  for (const [p, raw] of snap.entries()) {
    if (isHugoConfigPath(p)) {
      configPath = p;
      configRaw = raw;
      break;
    }
  }

  let siteSchema = createDefaultSiteSchema(configPath);
  const schemaRaw = snap.get(DRIFTWOOD_SCHEMA_PATH);
  if (schemaRaw) {
    try {
      const parsed = JSON.parse(schemaRaw);
      siteSchema = { ...siteSchema, ...parsed, configPath: parsed.configPath || configPath };
    } catch {
      // Keep default if invalid JSON
    }
  }

  const files: HugoFile[] = [];
  const dataFiles: HugoDataFile[] = [];
  const layoutFiles: HugoLayoutFile[] = [];

  for (const [path, raw] of snap.entries()) {
    if (path === DRIFTWOOD_SCHEMA_PATH || path.endsWith('/.gitkeep') || path === '.gitkeep') continue;
    const lower = path.toLowerCase();
    if (isHugoConfigPath(path, configPath)) {
      dataFiles.push(parseDataFile(path, raw, 'zenfs', siteSchema));
      continue;
    }
    if (classifyLayoutKind(path)) {
      layoutFiles.push(parseLayoutFile(path, raw, 'zenfs', siteSchema));
      continue;
    }
    if (lower.startsWith('data/') && /\.(yaml|yml|json|toml)$/i.test(lower)) {
      dataFiles.push(parseDataFile(path, raw, 'zenfs', siteSchema));
      continue;
    }
    const contentPrefix = normPath(siteSchema.contentPath || 'content').toLowerCase();
    const isNonPageDir = /^(layouts|archetypes|data|static|assets|public|resources|node_modules|\.git|\.github|\.driftwood|themes)\//.test(lower);
    const isRootDoc = !path.includes('/') && /^(readme|license|changelog|contributing|security|code_of_conduct)\.(md|markdown)$/i.test(lower);
    const inContentDir = lower.startsWith('content/') || (contentPrefix !== '' && (lower === contentPrefix || lower.startsWith(`${contentPrefix}/`)));
    if ((inContentDir || (!isNonPageDir && !isRootDoc)) && /\.(md|markdown)$/i.test(lower)) {
      files.push(parseHugoFile(raw, path, 'zenfs'));
    }
  }

  files.sort((a, b) => a.path.localeCompare(b.path));
  dataFiles.sort((a, b) => a.path.localeCompare(b.path));
  layoutFiles.sort((a, b) => a.path.localeCompare(b.path));

  return { files, dataFiles, layoutFiles, configRaw, configPath, siteSchema };
}

/* Unified Line Diff & Local Changes Calculation */
export function buildUnifiedDiff(prevRaw: string, nextRaw: string): {
  patch: string;
  additions: number;
  deletions: number;
} {
  const prevLines = prevRaw ? prevRaw.split('\n') : [];
  const nextLines = nextRaw ? nextRaw.split('\n') : [];
  let start = 0;
  while (start < prevLines.length && start < nextLines.length && prevLines[start] === nextLines[start]) {
    start++;
  }
  let endPrev = prevLines.length - 1;
  let endNext = nextLines.length - 1;
  while (endPrev >= start && endNext >= start && prevLines[endPrev] === nextLines[endNext]) {
    endPrev--;
    endNext--;
  }
  const removed = prevLines.slice(start, endPrev + 1);
  const added = nextLines.slice(start, endNext + 1);
  const ctxBefore = prevLines.slice(Math.max(0, start - 2), start).map((l) => ` ${l}`);
  const ctxAfter = nextLines.slice(endNext + 1, Math.min(nextLines.length, endNext + 3)).map((l) => ` ${l}`);
  const header = `@@ -${start + 1},${removed.length + ctxBefore.length + ctxAfter.length} +${start + 1},${added.length + ctxBefore.length + ctxAfter.length} @@`;
  const patchLines = [
    header,
    ...ctxBefore,
    ...removed.map((l) => `-${l}`),
    ...added.map((l) => `+${l}`),
    ...ctxAfter
  ];
  return {
    patch: patchLines.join('\n'),
    additions: added.length,
    deletions: removed.length
  };
}

export function computeLocalChanges(
  baseline: Map<string, string>,
  current: Map<string, string>,
  configPath = 'hugo.toml'
): LocalChangeItem[] {
  const allPaths = new Set<string>([...baseline.keys(), ...current.keys()]);
  const out: LocalChangeItem[] = [];
  for (const path of Array.from(allPaths).sort()) {
    const prev = baseline.get(path);
    const curr = current.get(path);
    if (prev === curr) continue;

    const status: LocalChangeItem['status'] =
      prev === undefined ? 'added' : curr === undefined ? 'deleted' : 'modified';
    const kind: LocalChangeItem['kind'] =
      path === DRIFTWOOD_SCHEMA_PATH
        ? 'schema'
        : isHugoConfigPath(path, configPath)
        ? 'config'
        : classifyLayoutKind(path)
        ? 'layout'
        : path.toLowerCase().startsWith('data/')
        ? 'data'
        : 'content';

    const diff = buildUnifiedDiff(prev || '', curr || '');
    out.push({
      path,
      kind,
      status,
      previousContent: prev || '',
      currentContent: curr || '',
      additions: diff.additions,
      deletions: diff.deletions,
      patch: diff.patch
    });
  }
  return out;
}

/* Rich Starter Hugo Site Generator */
export function createStarterSiteFiles(
  input: CreateWebsiteInput,
  authorName = 'Alex Morgan'
): { files: Record<string, string>; media: HugoMediaItem[]; site: ConnectedWebsite } {
  const slug = slugify(input.subdomain || input.name);
  const title = input.name || 'Driftwood Editorial';
  const baseURL = `https://${slug}.example.com/`;
  const schema = createDefaultSiteSchema('hugo.toml');

  schema.templateSchemas['layouts/home.html'] = {
    label: 'Home Landing Template',
    description: 'Hero slides carousel rendered above the homepage body',
    params: [
      { key: 'hero_badge', label: 'Hero Eyebrow', type: 'string', defaultValue: 'Release 2026' },
      { key: 'show_newsletter', label: 'Show Newsletter Box', type: 'boolean', defaultValue: true }
    ]
  };

  const today = new Date().toISOString().slice(0, 10);
  const files: Record<string, string> = {
    'hugo.toml': `baseURL = "${baseURL}"
languageCode = "en-us"
title = "${title}"
theme = "${input.theme || 'PaperMod'}"

[params]
author = "${authorName}"
description = "${input.description || 'Static editorial site powered by Hugo and Driftwood CMS.'}"
tagline = "Writing cleanly in Markdown with structured data."
`,
    [DRIFTWOOD_SCHEMA_PATH]: JSON.stringify(schema, null, 2) + '\n',
    'data/site.yaml': `# @schema ${JSON.stringify({
      label: 'Site Contact & Brand',
      description: 'Global contact details referenced inline across pages',
      mode: 'object',
      params: [
        { key: 'contact.email', label: 'Support Email', type: 'string', section: 'Contact' },
        { key: 'contact.phone', label: 'Phone', type: 'string', section: 'Contact' },
        { key: 'contact.location', label: 'City', type: 'string', section: 'Contact' },
        { key: 'announcement', label: 'Header Notice', type: 'text', section: 'Banner' }
      ]
    })}
contact:
  email: "support@${slug}.dev"
  phone: "+1 (415) 555-0192"
  location: "San Francisco, CA"
announcement: "Autumn issue now live — static speed with visual editing."
`,
    'data/team.json': JSON.stringify(
      {
        _schema: {
          label: 'Team Directory',
          description: 'Contributors and editors displayed on the About page',
          mode: 'list',
          params: [
            { key: 'name', label: 'Full Name', type: 'string', required: true },
            { key: 'role', label: 'Role', type: 'string', required: true },
            { key: 'bio', label: 'Short Bio', type: 'text' }
          ]
        },
        items: [
          { name: authorName, role: 'Managing Editor', bio: 'Leads editorial design and Hugo architecture.' },
          { name: 'Maya Lin', role: 'Staff Writer', bio: 'Covers static web engineering and typography.' }
        ]
      },
      null,
      2
    ),
    'layouts/home.html': `<!-- schema
label: Home Landing Template
description: Custom hero slides and options shown above the home page body
params:
  - key: hero_badge
    label: Hero Eyebrow
    type: string
  - key: show_newsletter
    label: Show Newsletter
    type: boolean
-->
{{ define "main" }}
  {{ .Content }}
{{ end }}
`,
    'layouts/shortcodes/youtube.html': `<!-- schema
label: YouTube Video
description: Responsive 16:9 embedded YouTube player
selfClosing: true
display: media
params:
  - key: id
    label: Video ID
    type: string
    required: true
  - key: title
    label: Caption
    type: string
-->
<div class="video-embed"><iframe src="https://www.youtube.com/embed/{{ .Get "id" }}" title="{{ .Get "title" }}"></iframe></div>
`,
    'layouts/shortcodes/callout.html': `<!-- schema
label: Editorial Callout
description: Highlighted note, tip, or warning banner
selfClosing: false
display: callout
params:
  - key: type
    label: Style
    type: select
    options: [info, tip, warning, danger]
  - key: title
    label: Heading
    type: string
-->
<aside class="callout callout-{{ .Get "type" }}">{{ .Inner | markdownify }}</aside>
`,
    'layouts/shortcodes/figure.html': `<!-- schema
label: Image Figure
description: Centered media block with caption
selfClosing: true
display: media
params:
  - key: src
    label: Image
    type: media
    required: true
  - key: caption
    label: Caption
    type: string
-->
<figure><img src="{{ .Get "src" }}" alt="{{ .Get "alt" }}" /><figcaption>{{ .Get "caption" }}</figcaption></figure>
`,
    'content/_index.md': `---
title: "${title}"
layout: "home"
hero_badge: "Static Editorial Studio"
show_newsletter: true
slides:
  - title: "Write Markdown, Preview Everything Live"
    caption: "Hover any shortcode or data token to edit structured fields inline."
    image: "/images/hero-studio.svg"
    cta_text: "Explore Docs"
    cta_url: "/about/"
  - title: "Zero Backend, Full Git Precision"
    caption: "Auto-save locally, push only selected files, and branch from any commit."
    image: "/images/workflow-grid.svg"
    cta_text: "Read Release Notes"
    cta_url: "/posts/welcome/"
---

Welcome to **${title}**. Need help anytime? Email {{< data "site.contact.email" >}} or call {{< data "site.contact.phone" >}}.

{{< callout type="info" title="Hover-to-Edit Active" >}}
Move your mouse over this notice, the video below, or any inline email address to switch smoothly into an inline edit form.
{{< /callout >}}

{{< youtube id="dQw4w9WgXcQ" title="Static Hugo Authoring Walkthrough" >}}
`,
    'content/about.md': `---
title: "About ${title}"
date: "${today}"
draft: false
description: "Our editorial mission and contact details."
---

Based in {{< data "site.contact.location" >}}, our team publishes static-first documentation and essays.

Reach the editorial desk at {{< data "site.contact.email" >}}.
`,
    'content/posts/welcome.md': `---
title: "Introducing Instant Auto-Save & Hover Forms"
date: "${today}"
author: "${authorName}"
tags:
  - hugo
  - release
draft: false
description: "How our static virtual filesystem keeps edits safe while letting you push selectively."
---

Every change you make in the editor auto-saves locally into memory and IndexedDB.

{{< callout type="tip" title="Try Editing Data References" >}}
Our primary support inbox is {{< data "site.contact.email" >}}. Hover over the email to pick a different key from your YAML, JSON, or hugo.toml files.
{{< /callout >}}

When you are ready, open **Dashboard → Local Changes** to inspect diffs, revert files, or push only chosen updates to any branch.
`
  };

  const sampleSvg = (label: string, c1: string, c2: string) =>
    `data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="960" height="540" fill="url(#g)"/><text x="480" y="280" text-anchor="middle" fill="#ffffff" font-family="sans-serif" font-size="34" font-weight="600">${label}</text></svg>`
    )}`;

  const media: HugoMediaItem[] = [
    {
      name: 'hero-studio.svg',
      path: 'static/images/hero-studio.svg',
      sha: 'local-svg-1',
      size: 420,
      url: sampleSvg('Editorial Studio', '#3b5bdb', '#1e293b')
    },
    {
      name: 'workflow-grid.svg',
      path: 'static/images/workflow-grid.svg',
      sha: 'local-svg-2',
      size: 420,
      url: sampleSvg('Git Snapshot Engine', '#0f766e', '#0f172a')
    }
  ];

  const now = new Date().toISOString();
  const site: ConnectedWebsite = {
    id: `site-${Date.now()}`,
    name: title,
    description: input.description || 'Static Hugo site in browser ZenFS',
    theme: input.theme || 'PaperMod',
    hugoVersion: 'v0.145.0 Extended',
    liveUrl: baseURL,
    storageMode: input.storageMode,
    lastSyncedAt: now,
    postCount: 1,
    pageCount: 2,
    dataFilesCount: 2,
    mediaCount: media.length,
    createdAt: now
  };

  return { files, media, site };
}
