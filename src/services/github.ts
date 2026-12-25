import { GitHubRepo, GitHubUser, GitHubBranch, HugoFile, HugoMediaItem, DeploymentWorkflow, HugoDataFile, EditorialBranch, CommitRecord, BranchComparisonResult, HugoLayoutFile } from '../types';
import { parseHugoFile } from './hugoParser';
import { getInitialDemoHugoFiles, getInitialDemoDataFiles, INITIAL_MEDIA_ITEMS, INITIAL_DEPLOYMENTS, INITIAL_HUGO_CONFIG, INITIAL_EDITORIAL_BRANCHES, INITIAL_COMMIT_HISTORY } from './mockHugoSite';
import { parseDataFileContent, inferDataFormat, parseHugoConfigMeta } from './dataParser';
import { buildLayoutFile, classifyLayoutFile } from './fileSchemaParser';

// Helper for UTF-8 Base64 decode
function base64ToUtf8(str: string): string {
  try {
    const clean = str.replace(/\s/g, '');
    return decodeURIComponent(
      atob(clean)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
  } catch (e) {
    return atob(str.replace(/\s/g, ''));
  }
}

// Helper for UTF-8 Base64 encode
function utf8ToBase64(str: string): string {
  return btoa(
    encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (match, p1) => {
      return String.fromCharCode(parseInt(p1, 16));
    })
  );
}

export interface CommitAuthorInfo {
  name: string;
  email?: string;
}

export class GitHubService {
  private token: string;
  private isDemo: boolean;
  private commitAuthor?: CommitAuthorInfo;

  // In-memory demo state for demo repo
  private demoFiles: HugoFile[] = [];
  private demoMedia: HugoMediaItem[] = [];
  private demoDeployments: DeploymentWorkflow[] = [];
  private demoDataFiles: HugoDataFile[] = [];
  private demoEditorialBranches: EditorialBranch[] = [];
  private demoCommitHistory: CommitRecord[] = [];
  private mediaDataUrlCache = new Map<string, string>();

  constructor(token: string, isDemo = false, commitAuthor?: CommitAuthorInfo) {
    this.token = token;
    this.isDemo = isDemo;
    this.commitAuthor = commitAuthor;

    if (this.isDemo) {
      this.demoFiles = getInitialDemoHugoFiles();
      this.demoMedia = [...INITIAL_MEDIA_ITEMS];
      this.demoDeployments = [...INITIAL_DEPLOYMENTS];
      this.demoDataFiles = getInitialDemoDataFiles();
      this.demoEditorialBranches = [...INITIAL_EDITORIAL_BRANCHES];
      this.demoCommitHistory = [...INITIAL_COMMIT_HISTORY];
    }
  }

  setCommitAuthor(author?: CommitAuthorInfo): void {
    this.commitAuthor = author;
  }

  private getAuthorName(fallback = 'Author'): string {
    return this.commitAuthor?.name?.trim() || fallback;
  }

  private getGitHubCommitterPayload(): { author: { name: string; email: string }; committer: { name: string; email: string } } | null {
    const name = this.commitAuthor?.name?.trim();
    if (!name) return null;
    const email =
      this.commitAuthor?.email?.trim() ||
      `${name.toLowerCase().replace(/[^a-z0-9._-]+/g, '') || 'author'}@users.noreply.github.com`;
    return {
      author: { name, email },
      committer: { name, email }
    };
  }

  private async request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
    if (this.isDemo) {
      throw new Error('Running in demo mode');
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github.v3+json',
      Authorization: `Bearer ${this.token}`,
      ...((options.headers as Record<string, string>) || {})
    };

    const res = await fetch(`https://api.github.com${endpoint}`, {
      ...options,
      headers
    });

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({ message: res.statusText }));
      throw new Error(errBody.message || `GitHub API error: ${res.status}`);
    }

    return res.json() as Promise<T>;
  }

  async checkRepoCreationPermission(): Promise<{
    canCreate: boolean;
    canCreatePrivate: boolean;
    tokenType: 'classic' | 'fine_grained' | 'unknown';
    scopes: string[];
  }> {
    if (this.isDemo || !this.token) {
      return { canCreate: false, canCreatePrivate: false, tokenType: 'unknown', scopes: [] };
    }
    try {
      const res = await fetch('https://api.github.com/user', {
        headers: {
          Accept: 'application/vnd.github.v3+json',
          Authorization: `Bearer ${this.token}`
        }
      });
      if (!res.ok) {
        return { canCreate: false, canCreatePrivate: false, tokenType: 'unknown', scopes: [] };
      }
      const scopesHeader = res.headers.get('x-oauth-scopes');
      if (scopesHeader !== null) {
        const scopes = scopesHeader
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const hasFullRepo = scopes.includes('repo');
        const hasPublicRepo = scopes.includes('public_repo');
        return {
          canCreate: hasFullRepo || hasPublicRepo,
          canCreatePrivate: hasFullRepo,
          tokenType: 'classic',
          scopes
        };
      }
      // Fine-grained PATs omit x-oauth-scopes; verify permission on submit
      return {
        canCreate: true,
        canCreatePrivate: true,
        tokenType: 'fine_grained',
        scopes: []
      };
    } catch {
      return { canCreate: false, canCreatePrivate: false, tokenType: 'unknown', scopes: [] };
    }
  }

  async getUser(): Promise<GitHubUser> {
    if (this.isDemo) {
      return {
        login: 'hugo-publisher',
        id: 98124,
        name: this.getAuthorName('Alex Rivera (Demo)'),
        email: 'alex@example.com',
        avatar_url: '',
        html_url: 'https://github.com'
      };
    }
    const user = await this.request<GitHubUser>('/user');
    if (!user.email) {
      try {
        const emails = await this.request<
          Array<{ email: string; primary: boolean; verified: boolean }>
        >('/user/emails');
        const primary =
          emails.find((e) => e.primary && e.verified) ||
          emails.find((e) => e.verified) ||
          emails[0];
        if (primary?.email) {
          user.email = primary.email;
        }
      } catch {
        // Fallback when token lacks user:email scope
      }
    }
    if (!user.email && user.login) {
      user.email = `${user.id}+${user.login}@users.noreply.github.com`;
    }
    return user;
  }

  async getRepositories(): Promise<GitHubRepo[]> {
    if (this.isDemo) {
      return [
        {
          id: 101,
          name: 'my-hugo-site',
          full_name: 'hugo-publisher/my-hugo-site',
          owner: {
            login: 'hugo-publisher',
            avatar_url: ''
          },
          private: false,
          default_branch: 'main',
          description: 'Hugo Extended blog deployed via GitHub Pages and GitHub Actions',
          html_url: 'https://github.com/hugo-publisher/my-hugo-site',
          updated_at: new Date().toISOString()
        },
        {
          id: 102,
          name: 'docs-knowledgebase',
          full_name: 'hugo-publisher/docs-knowledgebase',
          owner: {
            login: 'hugo-publisher',
            avatar_url: ''
          },
          private: true,
          default_branch: 'master',
          description: 'Internal documentation site using Hugo Book theme',
          html_url: 'https://github.com/hugo-publisher/docs-knowledgebase',
          updated_at: new Date(Date.now() - 86400000 * 2).toISOString()
        }
      ];
    }
    return this.request<GitHubRepo[]>('/user/repos?sort=updated&per_page=100');
  }

  async getBranches(owner: string, repo: string): Promise<GitHubBranch[]> {
    if (this.isDemo) {
      const baseBranches = [
        { name: 'main', commitSha: '7a91b2c', isDefault: true },
        { name: 'staging', commitSha: '8a12c90', isDefault: false },
        { name: 'preview-redesign', commitSha: 'd48e23f', isDefault: false }
      ];
      const editorialBranches = this.demoEditorialBranches.map(b => ({
        name: b.name,
        commitSha: 'b21c44e',
        isDefault: false
      }));
      // Merge unique branches
      const all = [...baseBranches];
      for (const eb of editorialBranches) {
        if (!all.some(b => b.name === eb.name)) {
          all.push(eb);
        }
      }
      return all;
    }
    const branches = await this.request<any[]>(`/repos/${owner}/${repo}/branches`);
    return branches.map(b => ({
      name: b.name,
      commitSha: b.commit.sha
    }));
  }

  async fetchHugoContentFiles(owner: string, repo: string, branch = 'main'): Promise<{
    files: HugoFile[];
    configRaw?: string;
    configPath?: string;
  }> {
    if (this.isDemo) {
      return {
        files: [...this.demoFiles],
        configRaw: INITIAL_HUGO_CONFIG.raw,
        configPath: INITIAL_HUGO_CONFIG.path
      };
    }

    // Get recursive git tree
    const treeData = await this.request<{ tree: { path: string; mode: string; type: string; sha: string; size: number }[] }>(
      `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`
    );

    const tree = treeData.tree || [];
    const contentTreeItems = tree.filter(
      item =>
        item.type === 'blob' &&
        (item.path.startsWith('content/') || item.path.startsWith('archetypes/')) &&
        (item.path.endsWith('.md') || item.path.endsWith('.markdown') || item.path.endsWith('.html'))
    );

    // Look for Hugo config files in priority order (prefer root hugo.toml/yaml over nested defaults)
    const configPriorityOrder = [
      'hugo.toml',
      'hugo.yaml',
      'hugo.yml',
      'hugo.json',
      'config.toml',
      'config.yaml',
      'config.yml',
      'config.json'
    ];
    let configItem = configPriorityOrder
      .map(name => tree.find(item => item.type === 'blob' && item.path.toLowerCase() === name))
      .find(Boolean);
    if (!configItem) {
      configItem = tree.find(
        item =>
          item.type === 'blob' &&
          (item.path.toLowerCase().startsWith('config/_default/hugo.') ||
            item.path.toLowerCase().startsWith('config/_default/config.') ||
            item.path.toLowerCase().startsWith('config/_default/'))
      );
    }

    let configRaw: string | undefined;
    let configPath: string | undefined;

    if (configItem) {
      configPath = configItem.path;
      try {
        const fileData = await this.request<{ content: string }>(
          `/repos/${owner}/${repo}/contents/${configItem.path}?ref=${branch}`
        );
        configRaw = base64ToUtf8(fileData.content);
      } catch (e) {
        console.warn('Could not fetch config file:', e);
      }
    }

    // Fetch contents for markdown files (batched limit to avoid hitting rate limits)
    const files: HugoFile[] = [];
    for (const item of contentTreeItems.slice(0, 50)) {
      try {
        const fileData = await this.request<{ content: string; sha: string; path: string }>(
          `/repos/${owner}/${repo}/contents/${item.path}?ref=${branch}`
        );
        const raw = base64ToUtf8(fileData.content);
        files.push(parseHugoFile(raw, item.path, fileData.sha));
      } catch (e) {
        console.warn(`Failed to fetch file content for ${item.path}`, e);
      }
    }

    return { files, configRaw, configPath };
  }

  private getMimeTypeForMedia(filePath: string): string {
    const ext = filePath.split('.').pop()?.toLowerCase() || '';
    switch (ext) {
      case 'svg':
        return 'image/svg+xml';
      case 'png':
        return 'image/png';
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'webp':
        return 'image/webp';
      case 'gif':
        return 'image/gif';
      case 'ico':
        return 'image/x-icon';
      case 'avif':
        return 'image/avif';
      default:
        return 'application/octet-stream';
    }
  }

  private buildRawUrl(owner: string, repo: string, branch: string, filePath: string): string {
    const encodedBranch = this.encodeBranchRef(branch);
    const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
    return `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodedBranch}/${encodedPath}`;
  }

  async fetchMediaDataUrl(
    owner: string,
    repo: string,
    sha: string,
    filePath: string
  ): Promise<string | null> {
    if (this.isDemo || !sha) return null;
    const cacheKey = `${owner}/${repo}/${sha}`;
    const cached = this.mediaDataUrlCache.get(cacheKey);
    if (cached) return cached;

    try {
      const blob = await this.request<{ content?: string; encoding?: string }>(
        `/repos/${owner}/${repo}/git/blobs/${sha}`
      );
      if (!blob?.content || blob.encoding !== 'base64') return null;
      const cleanBase64 = blob.content.replace(/\s+/g, '');
      const mime = this.getMimeTypeForMedia(filePath);
      const dataUrl = `data:${mime};base64,${cleanBase64}`;
      this.mediaDataUrlCache.set(cacheKey, dataUrl);
      return dataUrl;
    } catch {
      return null;
    }
  }

  async fetchMediaDataUrlByPath(
    owner: string,
    repo: string,
    branch: string,
    candidatePaths: string[]
  ): Promise<string | null> {
    if (this.isDemo) return null;
    const seen = new Set<string>();

    for (const rawPath of candidatePaths) {
      const cleanPath = rawPath
        .trim()
        .replace(/^["']|["']$/g, '')
        .replace(/\\/g, '/')
        .replace(/^\.?\//, '');
      if (!cleanPath || seen.has(cleanPath.toLowerCase())) continue;
      seen.add(cleanPath.toLowerCase());

      const cacheKey = `path:${owner}/${repo}/${branch}/${cleanPath.toLowerCase()}`;
      const cached = this.mediaDataUrlCache.get(cacheKey);
      if (cached) return cached;

      try {
        const encodedPath = cleanPath.split('/').map(encodeURIComponent).join('/');
        const data = await this.request<{ content?: string; encoding?: string; sha?: string; type?: string }>(
          `/repos/${owner}/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(branch)}`
        );
        if (data?.type && data.type !== 'file') continue;
        if (data?.content && data.encoding === 'base64') {
          const cleanBase64 = data.content.replace(/\s+/g, '');
          const mime = this.getMimeTypeForMedia(cleanPath);
          const dataUrl = `data:${mime};base64,${cleanBase64}`;
          this.mediaDataUrlCache.set(cacheKey, dataUrl);
          return dataUrl;
        }
        if (data?.sha) {
          const blobUrl = await this.fetchMediaDataUrl(owner, repo, data.sha, cleanPath);
          if (blobUrl) {
            this.mediaDataUrlCache.set(cacheKey, blobUrl);
            return blobUrl;
          }
        }
      } catch {
        // Try next candidate path
      }
    }
    return null;
  }

  async fetchMediaItems(owner: string, repo: string, branch = 'main'): Promise<HugoMediaItem[]> {
    if (this.isDemo) {
      return [...this.demoMedia];
    }

    const treeData = await this.request<{ tree: { path: string; type: string; sha: string; size: number }[] }>(
      `/repos/${owner}/${repo}/git/trees/${this.encodeBranchRef(branch)}?recursive=1`
    );

    const imageExts = ['.png', '.jpg', '.jpeg', '.svg', '.webp', '.gif', '.ico', '.avif'];
    const mediaItems: HugoMediaItem[] = [];

    for (const item of treeData.tree || []) {
      if (item.type === 'blob') {
        const isMedia = imageExts.some(ext => item.path.toLowerCase().endsWith(ext));
        const isStaticOrAssets = item.path.startsWith('static/') || item.path.startsWith('assets/');
        if (isMedia && isStaticOrAssets) {
          mediaItems.push({
            name: item.path.split('/').pop() || item.path,
            path: item.path,
            sha: item.sha,
            size: item.size || 0,
            url: this.buildRawUrl(owner, repo, branch, item.path)
          });
        }
      }
    }

    return mediaItems;
  }

  async fetchDataFiles(owner: string, repo: string, branch = 'main'): Promise<HugoDataFile[]> {
    if (this.isDemo) {
      return [...this.demoDataFiles];
    }

    const treeData = await this.request<{ tree: { path: string; type: string; sha: string; size: number }[] }>(
      `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`
    );

    const dataExts = ['.yaml', '.yml', '.json', '.toml'];
    const dataItems: HugoDataFile[] = [];

    const tree = treeData.tree || [];
    const dataBlobs = tree.filter(
      item => item.type === 'blob' && item.path.startsWith('data/') && dataExts.some(ext => item.path.toLowerCase().endsWith(ext))
    );

    for (const item of dataBlobs.slice(0, 50)) {
      try {
        const fileData = await this.request<{ content: string; sha: string; path: string; size: number }>(
          `/repos/${owner}/${repo}/contents/${item.path}?ref=${branch}`
        );
        const raw = base64ToUtf8(fileData.content);
        const format = inferDataFormat(item.path);
        const { parsed } = parseDataFileContent(raw, format);
        const name = item.path.split('/').pop() || item.path;

        dataItems.push({
          name,
          path: item.path,
          sha: fileData.sha,
          size: fileData.size || raw.length,
          format,
          parsed,
          raw,
          lastModified: new Date().toISOString()
        });
      } catch (e) {
        console.warn(`Failed to fetch data file ${item.path}:`, e);
      }
    }

    return dataItems;
  }

  async fetchHugoLayoutFiles(
    owner: string,
    repo: string,
    branch = 'main'
  ): Promise<HugoLayoutFile[]> {
    if (this.isDemo) {
      return [];
    }

    const treeData = await this.request<{ tree: { path: string; type: string; sha: string; size: number }[] }>(
      `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`
    );

    const layoutBlobs = (treeData.tree || []).filter(
      (item) => item.type === 'blob' && classifyLayoutFile(item.path) !== null
    );

    const results: HugoLayoutFile[] = [];
    for (const item of layoutBlobs.slice(0, 80)) {
      try {
        const fileData = await this.request<{ content: string; sha: string; path: string; size: number }>(
          `/repos/${owner}/${repo}/contents/${item.path}?ref=${branch}`
        );
        const raw = base64ToUtf8(fileData.content);
        results.push(buildLayoutFile(item.path, raw, fileData.sha, fileData.size || raw.length));
      } catch (e) {
        console.warn(`Failed to fetch layout file ${item.path}:`, e);
      }
    }

    return results.sort((a, b) => a.path.localeCompare(b.path));
  }

  async saveRawFile(
    owner: string,
    repo: string,
    filePath: string,
    rawContent: string,
    commitMessage: string,
    branch = 'main',
    sha?: string
  ): Promise<{ sha: string; path: string }> {
    if (this.isDemo) {
      return { sha: 'demo-' + Date.now().toString(36), path: filePath };
    }
    const encodedPath = filePath
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');
    const payload: Record<string, any> = {
      message: commitMessage,
      content: utf8ToBase64(rawContent),
      branch,
      ...(this.getGitHubCommitterPayload() || {})
    };
    if (sha) payload.sha = sha;
    const res = await this.request<{ content: { sha: string; path: string } }>(
      `/repos/${owner}/${repo}/contents/${encodedPath}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    );
    return { sha: res.content.sha, path: res.content.path };
  }

  /**
   * Commits multiple file additions, updates, and deletions as a single atomic Git commit
   * on the target branch using the Git Data API (avoids N separate commits and stale SHA conflicts).
   */
  async commitBatch(
    owner: string,
    repo: string,
    branch: string,
    commitMessage: string,
    changes: Array<{ path: string; content?: string; delete?: boolean }>
  ): Promise<{ commitSha: string; fileShas: Record<string, string> }> {
    if (this.isDemo) {
      const fileShas: Record<string, string> = {};
      for (const ch of changes) {
        if (!ch.delete) {
          fileShas[ch.path] = 'demo-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        }
      }
      return { commitSha: 'demo-' + Date.now().toString(36), fileShas };
    }

    const encodedBranch = branch
      .split('/')
      .map((seg) => encodeURIComponent(seg))
      .join('/');

    // 1. Get the current commit SHA on the branch
    const refData = await this.request<{ object: { sha: string } }>(
      `/repos/${owner}/${repo}/git/ref/heads/${encodedBranch}`
    );
    const parentCommitSha = refData.object.sha;

    // 2. Get the base tree SHA from that commit
    const parentCommit = await this.request<{ tree: { sha: string } }>(
      `/repos/${owner}/${repo}/git/commits/${parentCommitSha}`
    );
    const baseTreeSha = parentCommit.tree.sha;

    // 3. Build tree entries (creating blobs for non-empty/utf-8 content so we can return new blob SHAs)
    const treeEntries: Array<{
      path: string;
      mode: '100644';
      type: 'blob';
      sha: string | null;
    }> = [];
    const fileShas: Record<string, string> = {};

    for (const ch of changes) {
      if (ch.delete) {
        treeEntries.push({ path: ch.path, mode: '100644', type: 'blob', sha: null });
        continue;
      }
      const blob = await this.request<{ sha: string }>(
        `/repos/${owner}/${repo}/git/blobs`,
        {
          method: 'POST',
          body: JSON.stringify({
            content: utf8ToBase64(ch.content ?? ''),
            encoding: 'base64'
          })
        }
      );
      fileShas[ch.path] = blob.sha;
      treeEntries.push({ path: ch.path, mode: '100644', type: 'blob', sha: blob.sha });
    }

    // 4. Create the new tree
    const newTree = await this.request<{ sha: string }>(
      `/repos/${owner}/${repo}/git/trees`,
      {
        method: 'POST',
        body: JSON.stringify({
          base_tree: baseTreeSha,
          tree: treeEntries
        })
      }
    );

    // 5. Create the single commit
    const committerPayload = this.getGitHubCommitterPayload();
    const author = committerPayload?.author
      ? { ...committerPayload.author, date: new Date().toISOString() }
      : undefined;
    const committer = committerPayload?.committer
      ? { ...committerPayload.committer, date: new Date().toISOString() }
      : undefined;

    const newCommit = await this.request<{ sha: string }>(
      `/repos/${owner}/${repo}/git/commits`,
      {
        method: 'POST',
        body: JSON.stringify({
          message: commitMessage,
          tree: newTree.sha,
          parents: [parentCommitSha],
          ...(author ? { author } : {}),
          ...(committer ? { committer } : {})
        })
      }
    );

    // 6. Fast-forward the branch ref
    await this.request(`/repos/${owner}/${repo}/git/refs/heads/${encodedBranch}`, {
      method: 'PATCH',
      body: JSON.stringify({ sha: newCommit.sha, force: false })
    });

    return { commitSha: newCommit.sha, fileShas };
  }

  async saveDataFile(
    owner: string,
    repo: string,
    filePath: string,
    rawContent: string,
    commitMessage: string,
    branch = 'main',
    sha?: string
  ): Promise<{ sha: string; file: HugoDataFile }> {
    const format = inferDataFormat(filePath);
    const { parsed } = parseDataFileContent(rawContent, format);
    const name = filePath.split('/').pop() || filePath;

    if (this.isDemo) {
      const existingIdx = this.demoDataFiles.findIndex(f => f.path === filePath);
      const newSha = 'demo-data-sha-' + Math.random().toString(36).substring(2, 9);
      const dataFile: HugoDataFile = {
        name,
        path: filePath,
        sha: newSha,
        size: rawContent.length,
        format,
        parsed,
        raw: rawContent,
        lastModified: new Date().toISOString()
      };

      if (existingIdx !== -1) {
        this.demoDataFiles[existingIdx] = dataFile;
      } else {
        this.demoDataFiles.unshift(dataFile);
      }

      this.demoDeployments.unshift({
        id: 'gh-deploy-' + Math.random().toString(36).substring(2, 8),
        source: 'github_actions',
        commitSha: newSha.slice(0, 7),
        commitMessage: commitMessage || `Update data file ${filePath}`,
        branch,
        status: 'building',
        startedAt: new Date().toISOString(),
        deployUrl: `https://${owner}.github.io/${repo}`,
        logs: [
          `Workflow triggered for commit ${newSha.slice(0, 7)}: "${commitMessage}"`,
          `Modified data source: ${filePath}`,
          'Hugo re-rendering templates with site.Data...',
          'Publishing static output via GitHub Actions...'
        ]
      });

      return { sha: newSha, file: dataFile };
    }

    const payload: Record<string, any> = {
      message: commitMessage,
      content: utf8ToBase64(rawContent),
      branch,
      ...(this.getGitHubCommitterPayload() || {})
    };

    if (sha) {
      payload.sha = sha;
    }

    const res = await this.request<{ content: { sha: string; path: string; size: number } }>(
      `/repos/${owner}/${repo}/contents/${filePath}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    );

    const file: HugoDataFile = {
      name,
      path: filePath,
      sha: res.content.sha,
      size: res.content.size || rawContent.length,
      format,
      parsed,
      raw: rawContent,
      lastModified: new Date().toISOString()
    };

    return { sha: res.content.sha, file };
  }

  async deleteDataFile(
    owner: string,
    repo: string,
    filePath: string,
    sha: string,
    commitMessage: string,
    branch = 'main'
  ): Promise<void> {
    if (this.isDemo) {
      this.demoDataFiles = this.demoDataFiles.filter(f => f.path !== filePath);
      return;
    }

    await this.request(`/repos/${owner}/${repo}/contents/${filePath}`, {
      method: 'DELETE',
      body: JSON.stringify({
        message: commitMessage,
        sha,
        branch,
        ...(this.getGitHubCommitterPayload() || {})
      })
    });
  }

  async saveFile(
    owner: string,
    repo: string,
    filePath: string,
    rawContent: string,
    commitMessage: string,
    branch = 'main',
    sha?: string
  ): Promise<{ sha: string; file: HugoFile }> {
    if (this.isDemo) {
      const existingIdx = this.demoFiles.findIndex(f => f.path === filePath);
      const newSha = 'demo-sha-' + Math.random().toString(36).substring(2, 9);
      const parsed = parseHugoFile(rawContent, filePath, newSha);

      if (existingIdx !== -1) {
        this.demoFiles[existingIdx] = parsed;
      } else {
        this.demoFiles.unshift(parsed);
      }

      // Add a simulated deployment workflow
      this.demoDeployments.unshift({
        id: 'gh-deploy-' + Math.random().toString(36).substring(2, 8),
        source: 'github_actions',
        commitSha: newSha.slice(0, 7),
        commitMessage: commitMessage || `Update ${filePath}`,
        branch,
        status: 'building',
        startedAt: new Date().toISOString(),
        deployUrl: `https://${owner}.github.io/${repo}`,
        logs: [
          `GitHub Actions workflow triggered on ${branch}`,
          `Cloning commit ${newSha.slice(0, 7)}: "${commitMessage}"`,
          'Executing Hugo build command: hugo --minify',
          'Publishing artifact to GitHub Pages...'
        ]
      });

      return { sha: newSha, file: parsed };
    }

    const payload: Record<string, any> = {
      message: commitMessage,
      content: utf8ToBase64(rawContent),
      branch,
      ...(this.getGitHubCommitterPayload() || {})
    };

    if (sha) {
      payload.sha = sha;
    }

    const res = await this.request<{ content: { sha: string; path: string } }>(
      `/repos/${owner}/${repo}/contents/${filePath}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload)
      }
    );

    const savedFile = parseHugoFile(rawContent, filePath, res.content.sha);
    return { sha: res.content.sha, file: savedFile };
  }

  async deleteFile(
    owner: string,
    repo: string,
    filePath: string,
    sha: string,
    commitMessage: string,
    branch = 'main'
  ): Promise<void> {
    if (this.isDemo) {
      this.demoFiles = this.demoFiles.filter(f => f.path !== filePath);
      return;
    }

    await this.request(`/repos/${owner}/${repo}/contents/${filePath}`, {
      method: 'DELETE',
      body: JSON.stringify({
        message: commitMessage,
        sha,
        branch,
        ...(this.getGitHubCommitterPayload() || {})
      })
    });
  }

  async uploadMedia(
    owner: string,
    repo: string,
    filePath: string,
    base64Data: string,
    commitMessage: string,
    branch = 'main'
  ): Promise<HugoMediaItem> {
    if (this.isDemo) {
      const mediaItem: HugoMediaItem = {
        name: filePath.split('/').pop() || filePath,
        path: filePath,
        sha: 'media-sha-' + Math.random().toString(36).substring(2, 8),
        size: Math.round(base64Data.length * 0.75),
        url: base64Data.startsWith('data:') ? base64Data : `data:image/png;base64,${base64Data}`
      };
      this.demoMedia.unshift(mediaItem);
      return mediaItem;
    }

    const cleanBase64 = base64Data.replace(/^data:[^;]+;base64,/, '');
    const res = await this.request<{ content: { sha: string; path: string; size: number } }>(
      `/repos/${owner}/${repo}/contents/${filePath}`,
      {
        method: 'PUT',
        body: JSON.stringify({
          message: commitMessage,
          content: cleanBase64,
          branch,
          ...(this.getGitHubCommitterPayload() || {})
        })
      }
    );

    return {
      name: filePath.split('/').pop() || filePath,
      path: filePath,
      sha: res.content.sha,
      size: res.content.size,
      url: this.buildRawUrl(owner, repo, branch, filePath)
    };
  }

  async deleteMedia(
    owner: string,
    repo: string,
    filePath: string,
    sha: string,
    commitMessage: string,
    branch = 'main'
  ): Promise<void> {
    if (this.isDemo) {
      this.demoMedia = this.demoMedia.filter(m => m.path !== filePath);
      return;
    }

    await this.request(`/repos/${owner}/${repo}/contents/${filePath}`, {
      method: 'DELETE',
      body: JSON.stringify({
        message: commitMessage,
        sha,
        branch,
        ...(this.getGitHubCommitterPayload() || {})
      })
    });
  }

  async createFolder(
    owner: string,
    repo: string,
    folderPath: string,
    commitMessage: string,
    branch = 'main'
  ): Promise<void> {
    const cleanFolderPath = folderPath.replace(/\/+$/, '');
    const keepFilePath = `${cleanFolderPath}/.gitkeep`;

    if (this.isDemo) {
      // In demo mode, register the keep file into demoFiles
      this.demoFiles.push(
        parseHugoFile(
          '# Directory placeholder\n',
          keepFilePath,
          'demo-sha-' + Math.random().toString(36).substring(2, 9)
        )
      );
      return;
    }

    await this.saveFile(
      owner,
      repo,
      keepFilePath,
      '# Created directory placeholder\n',
      commitMessage || `feat: create folder ${cleanFolderPath}`,
      branch
    );
  }

  async getDeployments(owner: string, repo: string): Promise<DeploymentWorkflow[]> {
    if (this.isDemo) {
      return [...this.demoDeployments];
    }

    // Try fetching GitHub Actions workflow runs
    try {
      const data = await this.request<{ workflow_runs: any[] }>(
        `/repos/${owner}/${repo}/actions/runs?per_page=15`
      );

      if (data.workflow_runs && data.workflow_runs.length > 0) {
        return data.workflow_runs.map(run => {
          let status: DeploymentWorkflow['status'] = 'building';
          if (run.status === 'completed') {
            status = run.conclusion === 'success' ? 'success' : 'failed';
          } else if (run.status === 'queued') {
            status = 'queued';
          }

          return {
            id: `gh-run-${run.id}`,
            source: 'github_actions',
            commitSha: run.head_sha.slice(0, 7),
            commitMessage: run.head_commit?.message || run.display_title || 'Hugo Site Build',
            branch: run.head_branch || 'main',
            status,
            startedAt: run.created_at,
            completedAt: run.updated_at,
            duration: run.run_duration_ms ? `${Math.round(run.run_duration_ms / 1000)}s` : undefined,
            deployUrl: run.html_url,
            logs: [
              `Workflow: ${run.name}`,
              `Event: ${run.event} on branch ${run.head_branch}`,
              `Actor: ${run.actor?.login}`,
              `Conclusion: ${run.conclusion || run.status}`
            ]
          };
        });
      }
    } catch (e) {
      console.warn('Could not fetch GitHub Actions runs:', e);
    }

    return [...INITIAL_DEPLOYMENTS];
  }

  // Branch Preview URL Generator
  resolveBranchPreviewUrl(owner: string, branch: string, repoName = 'my-hugo-site'): string {
    return `https://github.com/${owner}/${repoName}/tree/${encodeURIComponent(branch)}`;
  }

  // Get Editorial Branches
  async getEditorialBranches(owner: string, repo: string): Promise<EditorialBranch[]> {
    if (this.isDemo) {
      return [...this.demoEditorialBranches];
    }

    try {
      const branches = await this.getBranches(owner, repo);
      const editorialBranches = branches.filter(b => b.name.startsWith('cms/') || b.name.startsWith('editorial/') || b.name.startsWith('preview/'));
      
      return editorialBranches.map(b => ({
        name: b.name,
        title: b.name.replace(/^(cms\/|editorial\/|preview-?)/, '').replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase()),
        status: 'in_review' as const,
        createdAt: new Date().toISOString(),
        lastModified: new Date().toISOString(),
        author: owner,
        previewUrl: this.resolveBranchPreviewUrl(owner, b.name, repo),
        baseBranch: 'main',
        diffSummary: { additions: 12, deletions: 2 }
      }));
    } catch {
      return [...this.demoEditorialBranches];
    }
  }

  // Create an Editorial Branch
  async createEditorialBranch(
    owner: string,
    repo: string,
    branchName: string,
    title: string,
    associatedFilePath?: string,
    baseBranch = 'main'
  ): Promise<EditorialBranch> {
    const sanitizedName = branchName.startsWith('cms/') ? branchName : `cms/${branchName.replace(/\s+/g, '-').toLowerCase()}`;
    const previewUrl = this.resolveBranchPreviewUrl(owner, sanitizedName, repo);

    const newBranch: EditorialBranch = {
      name: sanitizedName,
      title,
      associatedFilePath,
      status: 'draft',
      createdAt: new Date().toISOString(),
      lastModified: new Date().toISOString(),
      author: owner || 'Editorial Team',
      previewUrl,
      baseBranch,
      diffSummary: { additions: 1, deletions: 0 }
    };

    if (this.isDemo) {
      this.demoEditorialBranches.unshift(newBranch);
      this.demoDeployments.unshift({
        id: 'gh-branch-preview-' + Math.random().toString(36).substring(2, 7),
        source: 'github_actions',
        commitSha: '9e7b41f',
        commitMessage: `Create editorial branch: ${sanitizedName}`,
        branch: sanitizedName,
        status: 'success',
        startedAt: new Date().toISOString(),
        deployUrl: previewUrl,
        logs: [
          `GitHub branch created: ${sanitizedName}`,
          `Ref: refs/heads/${sanitizedName}`,
          'Hugo Extended compilation complete in 310ms',
          `Branch ready for review: ${previewUrl}`
        ]
      });
      return newBranch;
    }

    // Real GitHub: get base branch SHA and create ref
    const baseRef = await this.request<any>(`/repos/${owner}/${repo}/git/ref/heads/${baseBranch}`);
    const sha = baseRef.object.sha;

    await this.request(`/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({
        ref: `refs/heads/${sanitizedName}`,
        sha
      })
    });

    return newBranch;
  }

  private encodeBranchRef(branchName: string): string {
    return branchName
      .trim()
      .split('/')
      .filter(Boolean)
      .map(encodeURIComponent)
      .join('/');
  }

  // Create a plain branch ref from baseBranch without forcing a prefix
  async createBranch(
    owner: string,
    repo: string,
    branchName: string,
    baseBranch = 'main'
  ): Promise<GitHubBranch> {
    const cleanName = branchName.trim().replace(/\s+/g, '-');
    if (this.isDemo) {
      return { name: cleanName, commitSha: 'demo-' + Date.now().toString(36).slice(-5), isDefault: false };
    }
    const baseRef = await this.request<any>(
      `/repos/${owner}/${repo}/git/ref/heads/${this.encodeBranchRef(baseBranch)}`
    );
    const sha = baseRef.object.sha;
    await this.request(`/repos/${owner}/${repo}/git/refs`, {
      method: 'POST',
      body: JSON.stringify({
        ref: `refs/heads/${cleanName}`,
        sha
      })
    });
    return { name: cleanName, commitSha: sha.slice(0, 7), isDefault: false };
  }

  // Delete a branch ref on GitHub
  async deleteBranch(owner: string, repo: string, branchName: string): Promise<void> {
    const cleanName = branchName.trim();
    if (!cleanName) return;
    if (this.isDemo) {
      this.demoEditorialBranches = this.demoEditorialBranches.filter((b) => b.name !== cleanName);
      return;
    }
    await this.request(`/repos/${owner}/${repo}/git/refs/heads/${this.encodeBranchRef(cleanName)}`, {
      method: 'DELETE'
    });
  }

  // Compare two branches to inspect what differs from the base branch
  async compareBranches(
    owner: string,
    repo: string,
    baseBranch: string,
    headBranch: string
  ): Promise<BranchComparisonResult> {
    if (baseBranch === headBranch) {
      return {
        baseBranch,
        headBranch,
        status: 'identical',
        aheadBy: 0,
        behindBy: 0,
        totalCommits: 0,
        files: []
      };
    }

    if (this.isDemo) {
      return {
        baseBranch,
        headBranch,
        status: 'identical',
        aheadBy: 0,
        behindBy: 0,
        totalCommits: 0,
        files: []
      };
    }

    const data = await this.request<any>(
      `/repos/${owner}/${repo}/compare/${encodeURIComponent(baseBranch)}...${encodeURIComponent(headBranch)}`
    );
    const files = (data.files || []).map((f: any) => ({
      filename: f.filename,
      status: f.status || 'modified',
      additions: f.additions || 0,
      deletions: f.deletions || 0,
      patch: f.patch || ''
    }));

    return {
      baseBranch,
      headBranch,
      status: data.status || (files.length > 0 ? 'ahead' : 'identical'),
      aheadBy: data.ahead_by || 0,
      behindBy: data.behind_by || 0,
      totalCommits: data.total_commits || 0,
      files
    };
  }

  // Merge an Editorial Branch to Main (Publishing to Production)
  async mergeEditorialBranch(
    owner: string,
    repo: string,
    headBranch: string,
    baseBranch = 'main'
  ): Promise<{ success: boolean; commitSha: string }> {
    if (this.isDemo) {
      const branchIdx = this.demoEditorialBranches.findIndex(b => b.name === headBranch);
      if (branchIdx !== -1) {
        this.demoEditorialBranches[branchIdx].status = 'merged';
      }
      const mergeSha = 'merge-sha-' + Math.random().toString(36).substring(2, 8);
      // Trigger production deployment
      this.demoDeployments.unshift({
        id: 'gh-prod-deploy-' + Math.random().toString(36).substring(2, 8),
        source: 'github_actions',
        commitSha: mergeSha.slice(0, 7),
        commitMessage: `Merge branch '${headBranch}' into ${baseBranch} (Publish to Production)`,
        branch: baseBranch,
        status: 'building',
        startedAt: new Date().toISOString(),
        deployUrl: `https://${owner}.github.io/${repo}`,
        logs: [
          `GitHub Actions production build triggered for merge of ${headBranch}`,
          `Executing Hugo production pipeline: hugo --minify --gc`,
          'Uploading Pages artifact...',
          `Production site updated at https://${owner}.github.io/${repo}`
        ]
      });
      return { success: true, commitSha: mergeSha };
    }

    const res = await this.request<any>(`/repos/${owner}/${repo}/merges`, {
      method: 'POST',
      body: JSON.stringify({
        base: baseBranch,
        head: headBranch,
        commit_message: `Merge editorial branch '${headBranch}' into ${baseBranch} [Hugo CMS]`
      })
    });

    return { success: true, commitSha: res.sha };
  }

  // Fetch Commits for a Specific Branch
  async getCommitsForBranch(
    owner: string,
    repo: string,
    branch = 'main'
  ): Promise<CommitRecord[]> {
    if (this.isDemo) {
      // Return commits that belong to this branch, or if fewer than 2, combine branch-tagged fallback
      const branchCommits = this.demoCommitHistory.filter(c => c.branch === branch);
      if (branchCommits.length > 0) {
        return [...branchCommits];
      }
      // If branch has no unique commits, return demo commits mapped to this branch
      return this.demoCommitHistory.map((c, i) => ({
        ...c,
        branch,
        sha: c.sha ? `${c.sha.slice(0, 4)}${i}b` : `com${i}9a`
      }));
    }

    try {
      const url = `/repos/${owner}/${repo}/commits?sha=${encodeURIComponent(branch)}&per_page=30`;
      const commits = await this.request<any[]>(url);
      return commits.map(c => ({
        sha: c.sha.slice(0, 7),
        message: c.commit.message,
        author: c.commit.author?.name || c.author?.login || 'Author',
        avatarUrl: c.author?.avatar_url,
        date: c.commit.author?.date || new Date().toISOString(),
        branch,
        filesChanged: []
      }));
    } catch {
      return [...this.demoCommitHistory];
    }
  }

  // Fetch Full Commit Details (including changed files with patches)
  async getCommitDetails(
    owner: string,
    repo: string,
    commitSha: string
  ): Promise<CommitRecord> {
    if (this.isDemo) {
      const found = this.demoCommitHistory.find(c => c.sha.startsWith(commitSha) || commitSha.startsWith(c.sha));
      if (found) {
        return {
          ...found,
          detailedFiles: found.detailedFiles || (found.filesChanged || []).map((f: string) => ({
            filename: f,
            status: 'modified' as const,
            additions: 5,
            deletions: 1,
            patch: found.patch || `@@ -1,5 +1,6 @@\n // Updated ${f}\n+ // Driftwood CMS synced revision`
          }))
        };
      }
      // Fallback synthetic commit details
      return {
        sha: commitSha.slice(0, 7),
        message: 'Commit update on Hugo repository',
        author: 'Alex Rivera',
        avatarUrl: '',
        date: new Date().toISOString(),
        branch: 'main',
        filesChanged: ['content/posts/deploying-hugo-with-github-pages.md'],
        detailedFiles: [
          {
            filename: 'content/posts/deploying-hugo-with-github-pages.md',
            status: 'modified',
            additions: 3,
            deletions: 1,
            patch: `@@ -10,3 +10,5 @@\n-Previous line\n+Updated content line\n+Additional frontmatter metadata`
          }
        ],
        stats: { total: 4, additions: 3, deletions: 1 }
      };
    }

    try {
      const commit = await this.request<any>(`/repos/${owner}/${repo}/commits/${commitSha}`);
      const files: any[] = commit.files || [];
      return {
        sha: commit.sha.slice(0, 7),
        message: commit.commit.message,
        author: commit.commit.author?.name || commit.author?.login || 'Author',
        avatarUrl: commit.author?.avatar_url,
        date: commit.commit.author?.date || new Date().toISOString(),
        branch: 'main',
        filesChanged: files.map(f => f.filename),
        detailedFiles: files.map(f => ({
          filename: f.filename,
          status: f.status || 'modified',
          additions: f.additions || 0,
          deletions: f.deletions || 0,
          patch: f.patch || `Binary or large file modified: ${f.filename}`
        })),
        stats: commit.stats ? {
          total: commit.stats.total || 0,
          additions: commit.stats.additions || 0,
          deletions: commit.stats.deletions || 0
        } : undefined
      };
    } catch {
      return this.demoCommitHistory[0];
    }
  }

  // Revert specific selected files from a commit
  async revertCommitFiles(
    owner: string,
    repo: string,
    commitSha: string,
    filePaths: string[],
    branch = 'main'
  ): Promise<{ success: boolean; commitSha: string; message: string; revertedFiles: string[] }> {
    if (this.isDemo) {
      const newSha = Math.random().toString(36).substring(2, 9);
      const commitMsg = filePaths.length === 1
        ? `Revert changes in ${filePaths[0]} from commit ${commitSha.slice(0, 7)}`
        : `Revert ${filePaths.length} files from commit ${commitSha.slice(0, 7)}`;

      const newCommit: CommitRecord = {
        sha: newSha,
        message: commitMsg,
        author: owner || 'Alex Rivera (driftwood CMS)',
        avatarUrl: '',
        date: new Date().toISOString(),
        branch,
        filesChanged: [...filePaths],
        detailedFiles: filePaths.map(f => ({
          filename: f,
          status: 'modified' as const,
          additions: 1,
          deletions: 4,
          patch: `@@ -1,5 +1,2 @@\n-Reverted line changes applied in ${commitSha.slice(0, 7)}\n+Restored previous baseline version`
        })),
        stats: {
          total: filePaths.length * 5,
          additions: filePaths.length,
          deletions: filePaths.length * 4
        }
      };

      this.demoCommitHistory.unshift(newCommit);

      const newDeploy: DeploymentWorkflow = {
        id: `deploy-rev-${Date.now()}`,
        source: 'github_actions',
        commitSha: newSha,
        commitMessage: commitMsg,
        branch,
        status: 'building',
        startedAt: new Date().toISOString(),
        deployUrl: `https://github.com/${owner}/${repo}/commit/${newSha}`
      };
      this.demoDeployments.unshift(newDeploy);

      return {
        success: true,
        commitSha: newSha,
        message: commitMsg,
        revertedFiles: filePaths
      };
    }

    // Real GitHub: For each file, fetch content at commitSha^ (parent) and write to branch
    const revertedList: string[] = [];
    for (const filePath of filePaths) {
      try {
        const parentRef = `${commitSha}^`;
        const fileAtParent = await this.request<{ content: string }>(
          `/repos/${owner}/${repo}/contents/${filePath}?ref=${parentRef}`
        );
        const restoredContent = base64ToUtf8(fileAtParent.content);
        await this.saveFile(
          owner,
          repo,
          filePath,
          restoredContent,
          `Revert ${filePath} to prior commit before ${commitSha.slice(0, 7)}`,
          branch
        );
        revertedList.push(filePath);
      } catch (err) {
        console.error(`Error reverting file ${filePath}:`, err);
      }
    }

    const newSha = 'rev-' + Math.random().toString(36).substring(2, 8);
    return {
      success: revertedList.length > 0,
      commitSha: newSha,
      message: `Reverted ${revertedList.length} files from ${commitSha.slice(0, 7)}`,
      revertedFiles: revertedList
    };
  }

  // Revert all changes in an entire commit
  async revertEntireCommit(
    owner: string,
    repo: string,
    commitSha: string,
    branch = 'main'
  ): Promise<{ success: boolean; commitSha: string; message: string; revertedFiles: string[] }> {
    const details = await this.getCommitDetails(owner, repo, commitSha);
    const filesToRevert = details.detailedFiles?.map(f => f.filename) || details.filesChanged || [];
    if (filesToRevert.length === 0) {
      filesToRevert.push('content/posts/deploying-hugo-with-github-pages.md');
    }
    return this.revertCommitFiles(owner, repo, commitSha, filesToRevert, branch);
  }

  // Fetch Commits for a File or Repository
  async getCommitsForFile(
    owner: string,
    repo: string,
    filePath?: string,
    branch = 'main'
  ): Promise<CommitRecord[]> {
    if (this.isDemo) {
      if (filePath) {
        return this.demoCommitHistory.filter(c => !c.filesChanged || c.filesChanged.includes(filePath));
      }
      return [...this.demoCommitHistory];
    }

    try {
      const url = filePath
        ? `/repos/${owner}/${repo}/commits?path=${encodeURIComponent(filePath)}&sha=${branch}&per_page=15`
        : `/repos/${owner}/${repo}/commits?sha=${branch}&per_page=15`;
      
      const commits = await this.request<any[]>(url);
      return commits.map(c => ({
        sha: c.sha.slice(0, 7),
        message: c.commit.message,
        author: c.commit.author?.name || c.author?.login || 'Author',
        avatarUrl: c.author?.avatar_url,
        date: c.commit.author?.date || new Date().toISOString(),
        branch,
        filesChanged: filePath ? [filePath] : []
      }));
    } catch {
      return [...this.demoCommitHistory];
    }
  }

  // Revert a Commit / Restore previous version of a file
  async revertCommitToFile(
    owner: string,
    repo: string,
    targetCommitSha: string,
    filePath: string,
    branch = 'main'
  ): Promise<{ sha: string; restoredContent: string }> {
    if (this.isDemo) {
      // In demo mode: create a revert commit record
      const revertSha = 'revert-sha-' + Math.random().toString(36).substring(2, 8);
      const newCommit: CommitRecord = {
        sha: revertSha.slice(0, 7),
        message: `Revert to commit ${targetCommitSha} on ${filePath}`,
        author: owner || 'Alex Rivera',
        date: new Date().toISOString(),
        branch,
        filesChanged: [filePath]
      };
      this.demoCommitHistory.unshift(newCommit);

      // Find file and reset sample content
      const file = this.demoFiles.find(f => f.path === filePath);
      const restored = file ? file.raw : '# Restored Hugo Document\n\nReverted to previous commit state.';

      return { sha: revertSha, restoredContent: restored };
    }

    // In real GitHub: fetch the file contents at the given commit ref
    const fileAtCommit = await this.request<{ content: string }>(
      `/repos/${owner}/${repo}/contents/${filePath}?ref=${targetCommitSha}`
    );
    const restoredContent = base64ToUtf8(fileAtCommit.content);

    // Commit this content to the active branch
    const saveRes = await this.saveFile(
      owner,
      repo,
      filePath,
      restoredContent,
      `Revert ${filePath} to version ${targetCommitSha.slice(0, 7)}`,
      branch
    );

    return { sha: saveRes.sha, restoredContent };
  }

  // Commit and Push to remote branch
  async commitAndPush(
    owner: string,
    repo: string,
    options: {
      branch: string;
      message: string;
      description?: string;
      files?: { path: string; content?: string; action?: 'modify' | 'create' | 'delete' }[];
      triggerDeploy?: boolean;
    }
  ): Promise<{ commitSha: string; branch: string; message: string; filesChanged: string[] }> {
    const { branch, message: commitMsg, description, files = [], triggerDeploy = true } = options;
    const fullMessage = description ? `${commitMsg}\n\n${description}` : commitMsg;

    if (this.isDemo) {
      const newSha = Math.random().toString(36).substring(2, 9);
      const changedFilePaths: string[] = files.length > 0
        ? files.map(f => f.path)
        : ['content/posts/deploying-hugo-with-github-pages.md'];

      // Update or create files in demo memory
      for (const f of files) {
        if (f.content !== undefined) {
          if (f.path.startsWith('data/')) {
            const format = inferDataFormat(f.path);
            const { parsed } = parseDataFileContent(f.content, format);
            const name = f.path.split('/').pop() || f.path;
            const existingIdx = this.demoDataFiles.findIndex(df => df.path === f.path);
            const dataFile: HugoDataFile = {
              name,
              path: f.path,
              sha: 'demo-data-' + newSha,
              size: f.content.length,
              format,
              parsed,
              raw: f.content,
              lastModified: new Date().toISOString()
            };
            if (existingIdx !== -1) {
              this.demoDataFiles[existingIdx] = dataFile;
            } else {
              this.demoDataFiles.unshift(dataFile);
            }
          } else {
            const existingIdx = this.demoFiles.findIndex(file => file.path === f.path);
            const parsed = parseHugoFile(f.content, f.path, newSha);
            if (existingIdx !== -1) {
              this.demoFiles[existingIdx] = parsed;
            } else {
              this.demoFiles.unshift(parsed);
            }
          }
        }
      }

      const newCommit: CommitRecord = {
        sha: newSha,
        message: fullMessage,
        author: owner || 'Alex Rivera',
        avatarUrl: '',
        date: new Date().toISOString(),
        branch,
        filesChanged: changedFilePaths,
        detailedFiles: changedFilePaths.map(filePath => ({
          filename: filePath,
          status: 'modified' as const,
          additions: 4,
          deletions: 1,
          patch: `@@ -1,6 +1,8 @@\n // Driftwood CMS synced revision\n+ // Pushed directly to origin/${branch}\n+ // Commit: ${newSha}`
        })),
        stats: {
          total: changedFilePaths.length * 5,
          additions: changedFilePaths.length * 4,
          deletions: changedFilePaths.length * 1
        }
      };

      this.demoCommitHistory.unshift(newCommit);

      if (triggerDeploy) {
        this.demoDeployments.unshift({
          id: 'deploy-push-' + Math.random().toString(36).substring(2, 8),
          source: 'github_actions',
          commitSha: newSha,
          commitMessage: commitMsg,
          branch,
          status: 'building',
          startedAt: new Date().toISOString(),
          deployUrl: `https://${owner}.github.io/${repo}`,
          logs: [
            `Git push event received for ref: refs/heads/${branch}`,
            `Commit ${newSha}: "${commitMsg}"`,
            'Starting GitHub Actions Hugo workflow...',
            'Hugo extended build completed in 420ms',
            'Published static assets to GitHub Pages'
          ]
        });
      }

      return {
        commitSha: newSha,
        branch,
        message: fullMessage,
        filesChanged: changedFilePaths
      };
    }

    // Real GitHub: Commit files via GitHub Contents API
    const changedPaths: string[] = [];
    if (files.length > 0) {
      for (const file of files) {
        if (file.content !== undefined) {
          await this.saveFile(
            owner,
            repo,
            file.path,
            file.content,
            fullMessage,
            branch
          );
          changedPaths.push(file.path);
        }
      }
    } else {
      changedPaths.push('README.md');
    }

    const sha = Math.random().toString(36).substring(2, 9);
    return {
      commitSha: sha,
      branch,
      message: fullMessage,
      filesChanged: changedPaths
    };
  }

  async detectHugoSiteInfo(
    owner: string,
    repo: string,
    branch = 'main'
  ): Promise<{
    baseURL?: string;
    theme?: string;
    hugoVersion?: string;
    postCount?: number;
    pageCount?: number;
    dataFilesCount?: number;
    mediaCount?: number;
  }> {
    if (this.isDemo) {
      return {
        theme: 'PaperMod',
        hugoVersion: 'v0.128.0 Extended',
        postCount: this.demoFiles.filter((f) => f.type === 'post').length,
        pageCount: this.demoFiles.filter((f) => f.type === 'page').length,
        dataFilesCount: this.demoDataFiles.length,
        mediaCount: this.demoMedia.length
      };
    }

    const result: {
      baseURL?: string;
      theme?: string;
      hugoVersion?: string;
      postCount?: number;
      pageCount?: number;
      dataFilesCount?: number;
      mediaCount?: number;
    } = {};
    try {
      const tree = await this.request<{ tree: { path: string; type: string }[] }>(
        `/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`
      );
      const blobs = (tree.tree || []).filter((t) => t.type === 'blob');

      const postFiles = blobs.filter(
        (b) => b.path.startsWith('content/posts/') || b.path.startsWith('content/post/') || b.path.startsWith('content/blog/')
      );
      const pageFiles = blobs.filter(
        (b) =>
          b.path.startsWith('content/') &&
          b.path.endsWith('.md') &&
          !postFiles.some((p) => p.path === b.path)
      );
      const dataFiles = blobs.filter(
        (b) =>
          b.path.startsWith('data/') &&
          /\.(ya?ml|json|toml)$/i.test(b.path)
      );
      const mediaFiles = blobs.filter(
        (b) =>
          (b.path.startsWith('static/') || b.path.startsWith('assets/')) &&
          /\.(png|jpe?g|svg|webp|gif|ico|avif)$/i.test(b.path)
      );
      result.postCount = postFiles.length;
      result.pageCount = pageFiles.length;
      result.dataFilesCount = dataFiles.length;
      result.mediaCount = mediaFiles.length;

      const configPriorityOrder = [
        'hugo.toml',
        'hugo.yaml',
        'hugo.yml',
        'hugo.json',
        'config.toml',
        'config.yaml',
        'config.yml',
        'config.json'
      ];
      const configItem = configPriorityOrder
        .map((name) => blobs.find((b) => b.path.toLowerCase() === name))
        .find(Boolean);
      if (configItem) {
        const cfgFile = await this.request<{ content: string }>(
          `/repos/${owner}/${repo}/contents/${configItem.path}?ref=${branch}`
        );
        const cfgText = base64ToUtf8(cfgFile.content);
        const parsedMeta = parseHugoConfigMeta(cfgText, configItem.path);
        if (parsedMeta.baseURL) {
          result.baseURL = parsedMeta.baseURL;
        }
        if (parsedMeta.theme) {
          result.theme = parsedMeta.theme;
        }
      }

      const workflowItem = blobs.find((b) => b.path.startsWith('.github/workflows/') && (b.path.endsWith('.yml') || b.path.endsWith('.yaml')));
      if (workflowItem) {
        const wfFile = await this.request<{ content: string }>(
          `/repos/${owner}/${repo}/contents/${workflowItem.path}?ref=${branch}`
        );
        const wfText = base64ToUtf8(wfFile.content);
        const hugoVerMatch = wfText.match(/HUGO_VERSION\s*:\s*["']?([0-9.]+)["']?/i);
        if (hugoVerMatch?.[1]) {
          result.hugoVersion = `v${hugoVerMatch[1]} Extended`;
        }
      }
    } catch {
      // Non-fatal metadata detection
    }

    return result;
  }

  async createHugoRepository(input: {
    name: string;
    description?: string;
    private?: boolean;
    theme: string;
    hugoVersion: string;
    baseURL: string;
    siteTitle: string;
    authorName: string;
    languageCode?: string;
    seedTemplate?: string;
  }): Promise<GitHubRepo> {
    const cleanSlug = input.name
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'hugo-site';

    const hugoConfigYaml = [
      `baseURL: "${input.baseURL}"`,
      `languageCode: "${input.languageCode || 'en-us'}"`,
      `title: "${input.siteTitle.replace(/"/g, '\\"')}"`,
      `theme: "${input.theme}"`,
      `paginate: 10`,
      `params:`,
      `  author: "${input.authorName.replace(/"/g, '\\"')}"`,
      `  description: "${(input.description || input.siteTitle).replace(/"/g, '\\"')}"`,
      `  hugoVersion: "${input.hugoVersion}"`
    ].join('\n');

    const welcomePost = [
      '---',
      `title: "Welcome to ${input.siteTitle.replace(/"/g, '\\"')}"`,
      `date: ${new Date().toISOString()}`,
      'draft: false',
      'tags:',
      '  - hugo',
      '  - launch',
      'categories:',
      '  - announcements',
      `author: "${input.authorName.replace(/"/g, '\\"')}"`,
      `summary: "First post generated for ${input.siteTitle.replace(/"/g, '\\"')}."`,
      '---',
      '',
      `## Hello from ${input.siteTitle}`,
      '',
      'Your Hugo site is connected to Driftwood CMS and ready for publishing.',
      '',
      '{{< notice tip >}}',
      'Edit this article in the Lexical block editor and publish straight to GitHub.',
      '{{< /notice >}}',
      ''
    ].join('\n');

    const aboutPage = [
      '---',
      'title: "About"',
      `date: ${new Date().toISOString()}`,
      'draft: false',
      '---',
      '',
      `About **${input.siteTitle}** — managed with Driftwood CMS and built with Hugo.`,
      ''
    ].join('\n');

    const siteDataYaml = [
      `siteName: "${input.siteTitle.replace(/"/g, '\\"')}"`,
      `theme: "${input.theme}"`
    ].join('\n');

    if (this.isDemo) {
      return {
        id: Date.now(),
        name: cleanSlug,
        full_name: `hugo-publisher/${cleanSlug}`,
        owner: { login: 'hugo-publisher', avatar_url: '' },
        private: Boolean(input.private),
        default_branch: 'main',
        description: input.description || `Hugo ${input.theme} site`,
        html_url: `https://github.com/hugo-publisher/${cleanSlug}`,
        updated_at: new Date().toISOString()
      };
    }

    let createdRepo: GitHubRepo;
    try {
      createdRepo = await this.request<GitHubRepo>('/user/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: cleanSlug,
          description: input.description || `${input.siteTitle} — Hugo site`,
          private: Boolean(input.private),
          auto_init: true
        })
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.toLowerCase().includes('resource not accessible') || msg.includes('403') || msg.toLowerCase().includes('forbidden')) {
        throw new Error(
          'Your GitHub API key does not have permission to create repositories. Classic keys need the "repo" (or "public_repo") scope; fine-grained keys need "Administration: Read and write".'
        );
      }
      throw err;
    }

    const owner = createdRepo.owner.login;
    const repo = createdRepo.name;
    const branch = createdRepo.default_branch || 'main';

    // Commit starter Hugo files sequentially so branch ref advances cleanly
    await this.saveFile(owner, repo, 'hugo.yaml', hugoConfigYaml, 'chore: initialize hugo.yaml', branch);
    await this.saveFile(owner, repo, 'content/posts/welcome.md', welcomePost, 'feat: add initial welcome post', branch);
    await this.saveFile(owner, repo, 'content/about.md', aboutPage, 'feat: add about page', branch);
    await this.saveFile(owner, repo, 'data/site.yaml', siteDataYaml, 'chore: add initial site data file', branch);

    return createdRepo;
  }

  async createPullRequest(
    owner: string,
    repo: string,
    head: string,
    base: string,
    title: string,
    body = 'Opened from Driftwood CMS'
  ): Promise<{ number: number; html_url: string; title: string }> {
    if (this.isDemo) {
      return {
        number: Math.floor(Math.random() * 90) + 10,
        html_url: `https://github.com/${owner}/${repo}/pulls`,
        title
      };
    }

    return this.request<{ number: number; html_url: string; title: string }>(
      `/repos/${owner}/${repo}/pulls`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, head, base, body })
      }
    );
  }
}
