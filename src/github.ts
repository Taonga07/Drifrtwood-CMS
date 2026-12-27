import { Octokit } from '@octokit/rest';
import { createStore, del, get, set } from 'idb-keyval';
import {
  CommitFileChange,
  CommitRecord,
  CommitTreeEntry,
  ConnectedWebsite,
  DeviceCredentials,
  GitHubBranch,
  GitHubRepo,
  GitHubUser,
  HugoMediaItem
} from './types';
import { normPath } from './hugo';

const metaStore = createStore('driftwood-meta-db', 'registry');
const CREDENTIALS_LS_KEY = 'driftwood_credentials_v2';
const WEBSITES_LS_KEY = 'driftwood_websites_v2';
const ACTIVE_SITE_LS_KEY = 'driftwood_active_site_v2';

const TEXT_EXT_RE = /\.(md|markdown|yaml|yml|toml|json|html|htm|css|js|ts|txt|xml|svg)$/i;
const MEDIA_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif|ico)$/i;
const encPathSegs = (p: string) => normPath(p).split('/').filter(Boolean).map(encodeURIComponent).join('/');

function encodeBase64Utf8(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeBase64Utf8(b64: string): string {
  const clean = (b64 || '').replace(/\s+/g, '');
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export class GitHubClient {
  private octokit: Octokit;
  private author: { name: string; email?: string };

  constructor(token?: string, author: { name: string; email?: string } = { name: 'Author' }) {
    this.octokit = new Octokit(token ? { auth: token } : {});
    this.author = author;
  }

  setAuthor(author: { name: string; email?: string }) {
    this.author = author;
  }

  async getUser(): Promise<GitHubUser> {
    const { data } = await this.octokit.rest.users.getAuthenticated();
    return {
      login: data.login,
      id: data.id,
      avatar_url: data.avatar_url,
      name: data.name || data.login,
      email: data.email || undefined,
      html_url: data.html_url
    };
  }

  async getRepositories(): Promise<GitHubRepo[]> {
    const { data } = await this.octokit.rest.repos.listForAuthenticatedUser({
      sort: 'updated',
      per_page: 50,
      affiliation: 'owner,collaborator,organization_member'
    });
    return data.map((r) => ({
      id: r.id,
      name: r.name,
      full_name: r.full_name,
      owner: { login: r.owner.login, avatar_url: r.owner.avatar_url },
      private: r.private,
      default_branch: r.default_branch,
      description: r.description,
      html_url: r.html_url,
      updated_at: r.updated_at || new Date().toISOString()
    }));
  }

  async createRepository(name: string, description: string, isPrivate: boolean): Promise<GitHubRepo> {
    const { data } = await this.octokit.rest.repos.createForAuthenticatedUser({
      name,
      description,
      private: isPrivate,
      auto_init: true
    });
    return {
      id: data.id,
      name: data.name,
      full_name: data.full_name,
      owner: { login: data.owner.login, avatar_url: data.owner.avatar_url },
      private: data.private,
      default_branch: data.default_branch || 'main',
      description: data.description,
      html_url: data.html_url,
      updated_at: data.updated_at || new Date().toISOString()
    };
  }

  async getBranches(owner: string, repo: string, defaultBranch = 'main'): Promise<GitHubBranch[]> {
    const { data } = await this.octokit.rest.repos.listBranches({ owner, repo, per_page: 60 });
    return data.map((b) => ({
      name: b.name,
      commitSha: b.commit.sha,
      isDefault: b.name === defaultBranch
    }));
  }

  async createBranch(owner: string, repo: string, newBranch: string, fromBranch: string): Promise<void> {
    const { data: ref } = await this.octokit.rest.git.getRef({
      owner,
      repo,
      ref: `heads/${fromBranch}`
    });
    await this.createBranchFromSha(owner, repo, newBranch, ref.object.sha);
  }

  async createBranchFromSha(owner: string, repo: string, newBranch: string, sha: string): Promise<void> {
    const clean = newBranch.trim().replace(/\s+/g, '-');
    await this.octokit.rest.git.createRef({
      owner,
      repo,
      ref: `refs/heads/${clean}`,
      sha
    });
  }

  async deleteBranch(owner: string, repo: string, branch: string): Promise<void> {
    await this.octokit.rest.git.deleteRef({ owner, repo, ref: `heads/${branch}` });
  }

  async fetchRepoIntoSnapshot(
    owner: string,
    repo: string,
    branch: string
  ): Promise<{ files: Record<string, string>; media: HugoMediaItem[]; headSha: string }> {
    const { data: ref } = await this.octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
    const headSha = ref.object.sha;
    const { data: treeData } = await this.octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: headSha,
      recursive: '1'
    });

    const blobs = (treeData.tree || []).filter((item) => item.type === 'blob' && item.path && item.sha);
    const media: HugoMediaItem[] = [];
    const textTargets: Array<{ path: string; sha: string }> = [];

    for (const item of blobs) {
      const p = normPath(item.path!);
      if (MEDIA_EXT_RE.test(p) && !p.startsWith('layouts/')) {
        media.push({
          name: p.split('/').pop() || p,
          path: p,
          sha: item.sha!,
          size: item.size || 0,
          url: `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encPathSegs(branch)}/${encPathSegs(p)}`
        });
      }
      const isUsefulText =
        p === '.driftwood/schemas.json' ||
        /^(hugo|config)\.(toml|yaml|yml|json)$/i.test(p) ||
        /^config\/.+\.(toml|yaml|yml|json)$/i.test(p) ||
        ((p.startsWith('content/') ||
          p.startsWith('data/') ||
          p.startsWith('layouts/') ||
          p.startsWith('archetypes/')) &&
          TEXT_EXT_RE.test(p));
      if (isUsefulText && (item.size || 0) < 1_500_000) {
        textTargets.push({ path: p, sha: item.sha! });
      }
    }

    const files: Record<string, string> = {};
    const BATCH = 12;
    for (let i = 0; i < textTargets.length; i += BATCH) {
      const chunk = textTargets.slice(i, i + BATCH);
      const resolved = await Promise.all(
        chunk.map(async ({ path, sha }) => {
          try {
            const { data } = await this.octokit.rest.git.getBlob({ owner, repo, file_sha: sha });
            return { path, text: decodeBase64Utf8(data.content) };
          } catch {
            return null;
          }
        })
      );
      for (const r of resolved) {
        if (r) files[r.path] = r.text;
      }
    }

    return { files, media, headSha };
  }

  async fetchMediaDataUrl(owner: string, repo: string, sha: string, path: string): Promise<string | null> {
    try {
      const { data } = await this.octokit.rest.git.getBlob({ owner, repo, file_sha: sha });
      const clean = data.content.replace(/\s+/g, '');
      const ext = (path.split('.').pop() || 'png').toLowerCase();
      const mime =
        ext === 'svg'
          ? 'image/svg+xml'
          : ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
          ? 'image/webp'
          : ext === 'gif'
          ? 'image/gif'
          : 'image/png';
      return `data:${mime};base64,${clean}`;
    } catch {
      return null;
    }
  }

  async uploadMedia(
    owner: string,
    repo: string,
    path: string,
    base64OrDataUrl: string,
    message: string,
    branch: string,
    existingSha?: string
  ): Promise<HugoMediaItem> {
    const cleanB64 = base64OrDataUrl.includes(',') ? base64OrDataUrl.split(',')[1] : base64OrDataUrl;
    const cleanPath = normPath(path);
    const { data } = await this.octokit.rest.repos.createOrUpdateFileContents({
      owner,
      repo,
      path: cleanPath,
      message,
      content: cleanB64,
      branch,
      ...(existingSha && !existingSha.startsWith('local-') && !existingSha.startsWith('fs-') ? { sha: existingSha } : {}),
      committer: this.author.email ? { name: this.author.name, email: this.author.email } : undefined
    });
    return {
      name: cleanPath.split('/').pop() || cleanPath,
      path: cleanPath,
      sha: data.content?.sha || `gh-${Date.now()}`,
      size: Math.round(cleanB64.length * 0.75),
      url: base64OrDataUrl.startsWith('data:')
        ? base64OrDataUrl
        : `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encPathSegs(branch)}/${encPathSegs(cleanPath)}`
    };
  }

  async deleteMedia(owner: string, repo: string, path: string, sha: string, message: string, branch: string): Promise<void> {
    await this.octokit.rest.repos.deleteFile({ owner, repo, path: normPath(path), message, sha, branch });
  }

  /* Selective Atomic Commit (Push Only Chosen Files) */
  async pushSelectedFiles(
    owner: string,
    repo: string,
    branch: string,
    message: string,
    changes: Array<{ path: string; content: string | null }>
  ): Promise<string> {
    const { data: ref } = await this.octokit.rest.git.getRef({ owner, repo, ref: `heads/${branch}` });
    const parentSha = ref.object.sha;
    const { data: parentCommit } = await this.octokit.rest.git.getCommit({
      owner,
      repo,
      commit_sha: parentSha
    });

    const treeEntries = await Promise.all(
      changes.map(async (ch) => {
        const cleanPath = normPath(ch.path);
        if (ch.content === null) {
          return { path: cleanPath, mode: '100644' as const, type: 'blob' as const, sha: null };
        }
        const { data: blob } = await this.octokit.rest.git.createBlob({
          owner,
          repo,
          content: encodeBase64Utf8(ch.content),
          encoding: 'base64'
        });
        return { path: cleanPath, mode: '100644' as const, type: 'blob' as const, sha: blob.sha };
      })
    );

    const { data: tree } = await this.octokit.rest.git.createTree({
      owner,
      repo,
      base_tree: parentCommit.tree.sha,
      tree: treeEntries
    });

    const { data: commit } = await this.octokit.rest.git.createCommit({
      owner,
      repo,
      message,
      tree: tree.sha,
      parents: [parentSha],
      author: this.author.email
        ? { name: this.author.name, email: this.author.email, date: new Date().toISOString() }
        : undefined
    });

    await this.octokit.rest.git.updateRef({ owner, repo, ref: `heads/${branch}`, sha: commit.sha });
    return commit.sha;
  }

  /* Commit Listing & Snapshot Inspection */
  async listCommits(owner: string, repo: string, branch: string, perPage = 30): Promise<CommitRecord[]> {
    const { data } = await this.octokit.rest.repos.listCommits({ owner, repo, sha: branch, per_page: perPage });
    return data.map((c) => ({
      sha: c.sha,
      message: c.commit.message,
      author: c.commit.author?.name || c.author?.login || 'Author',
      avatarUrl: c.author?.avatar_url,
      date: c.commit.author?.date || new Date().toISOString(),
      branch
    }));
  }

  async getCommitDetail(owner: string, repo: string, sha: string, branch: string): Promise<CommitRecord> {
    const { data } = await this.octokit.rest.repos.getCommit({ owner, repo, ref: sha });
    const detailedFiles: CommitFileChange[] = (data.files || []).map((f) => ({
      filename: f.filename,
      status: (f.status as CommitFileChange['status']) || 'modified',
      additions: f.additions,
      deletions: f.deletions,
      patch: f.patch
    }));
    return {
      sha: data.sha,
      message: data.commit.message,
      author: data.commit.author?.name || data.author?.login || 'Author',
      avatarUrl: data.author?.avatar_url,
      date: data.commit.author?.date || new Date().toISOString(),
      branch,
      filesChanged: detailedFiles.map((f) => f.filename),
      detailedFiles,
      stats: data.stats
        ? { total: data.stats.total || 0, additions: data.stats.additions || 0, deletions: data.stats.deletions || 0 }
        : undefined
    };
  }

  async fetchTreeAtCommit(owner: string, repo: string, commitSha: string): Promise<CommitTreeEntry[]> {
    const { data } = await this.octokit.rest.git.getTree({
      owner,
      repo,
      tree_sha: commitSha,
      recursive: '1'
    });
    return (data.tree || [])
      .filter((t): t is typeof t & { path: string; sha: string } => Boolean(t.path && t.sha && t.type === 'blob'))
      .map((t) => ({ path: t.path, sha: t.sha, size: t.size, type: 'blob' }));
  }

  async fetchBlobText(owner: string, repo: string, blobSha: string): Promise<string> {
    const { data } = await this.octokit.rest.git.getBlob({ owner, repo, file_sha: blobSha });
    return decodeBase64Utf8(data.content);
  }
}

/* Local Credentials & Websites Registry (IndexedDB + Sync Cache) */
export const registryService = {
  getCredentialsSync(): DeviceCredentials | null {
    try {
      const raw = localStorage.getItem(CREDENTIALS_LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  async loadCredentials(): Promise<DeviceCredentials | null> {
    const idb = await get<DeviceCredentials>('creds', metaStore).catch(() => undefined);
    if (idb) {
      localStorage.setItem(CREDENTIALS_LS_KEY, JSON.stringify(idb));
      return idb;
    }
    return this.getCredentialsSync();
  },
  async saveCredentials(creds: DeviceCredentials | null): Promise<void> {
    if (!creds) {
      localStorage.removeItem(CREDENTIALS_LS_KEY);
      await del('creds', metaStore).catch(() => undefined);
      return;
    }
    localStorage.setItem(CREDENTIALS_LS_KEY, JSON.stringify(creds));
    await set('creds', creds, metaStore).catch(() => undefined);
  },
  getWebsitesSync(): ConnectedWebsite[] {
    try {
      const raw = localStorage.getItem(WEBSITES_LS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  },
  async saveWebsites(list: ConnectedWebsite[]): Promise<void> {
    localStorage.setItem(WEBSITES_LS_KEY, JSON.stringify(list));
    await set('websites', list, metaStore).catch(() => undefined);
  },
  getActiveSiteId(): string | null {
    return localStorage.getItem(ACTIVE_SITE_LS_KEY);
  },
  setActiveSiteId(id: string | null) {
    if (id) localStorage.setItem(ACTIVE_SITE_LS_KEY, id);
    else localStorage.removeItem(ACTIVE_SITE_LS_KEY);
  }
};
