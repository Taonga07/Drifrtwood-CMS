import { ConnectedWebsite, CreateWebsiteInput, WebsiteOnlineStatus } from '../types';

const STORAGE_KEY_SITES = 'driftwood_sites';
const LEGACY_STORAGE_KEY_SITES = 'driftwood_connected_websites';
const STORAGE_KEY_ACTIVE_WEBSITE = 'driftwood_active_website_id';

export interface ThemeTemplate {
  id: string;
  name: string;
  badge: string;
  author: string;
  description: string;
  category: 'blog' | 'docs' | 'portfolio' | 'landing';
  features: string[];
  recommendedHugo: string;
  previewGradient: string;
  avatarColor: string;
  iconName: string;
}

export const AVAILABLE_THEMES: ThemeTemplate[] = [
  {
    id: 'PaperMod',
    name: 'Hugo PaperMod',
    badge: 'Popular',
    author: 'adityatelange',
    description: 'Fast, clean, elegant and responsive Hugo theme with full search, dark mode & social cards.',
    category: 'blog',
    features: ['Instant Search (Fuse.js)', 'Cover Images', 'Syntax Highlighting', 'Archive View', 'SEO & OpenGraph'],
    recommendedHugo: 'v0.124.0 Extended',
    previewGradient: 'from-amber-500/20 via-orange-500/10 to-transparent',
    avatarColor: '#f59e0b',
    iconName: 'file-text'
  },
  {
    id: 'Congo',
    name: 'Congo',
    badge: 'Modern',
    author: 'jpanther',
    description: 'Modern, lightweight and deeply configurable theme powered by Tailwind CSS 3.',
    category: 'portfolio',
    features: ['Tailwind CSS', 'Multi-author Support', 'Visual Project Showcase', 'Robots & Sitemap', 'KaTeX Math'],
    recommendedHugo: 'v0.128.0 Extended',
    previewGradient: 'from-emerald-500/20 via-teal-500/10 to-transparent',
    avatarColor: '#10b981',
    iconName: 'code'
  },
  {
    id: 'Blowfish',
    name: 'Blowfish',
    badge: 'Feature Rich',
    author: 'nunocoracao',
    description: 'Extremely dynamic and visually rich theme for developers, portfolios, tech stacks and articles.',
    category: 'portfolio',
    features: ['Dynamic Hero Header', 'Interactive Charts', 'Forms', 'Multi-Language', 'RSS Feeds'],
    recommendedHugo: 'v0.126.1 Extended',
    previewGradient: 'from-blue-500/20 via-indigo-500/10 to-transparent',
    avatarColor: '#3b82f6',
    iconName: 'thunderbolt'
  },
  {
    id: 'Hugo Book',
    name: 'Hugo Book & Docsy',
    badge: 'Knowledge Base',
    author: 'alex-shpak',
    description: 'Documentation and knowledge base theme as simple as a book with nested chapters and quick navigation.',
    category: 'docs',
    features: ['Multi-level Tree Navigation', 'Version Picker', 'Live Search', 'Table of Contents', 'Offline Service Worker'],
    recommendedHugo: 'v0.128.0 Extended',
    previewGradient: 'from-purple-500/20 via-fuchsia-500/10 to-transparent',
    avatarColor: '#8b5cf6',
    iconName: 'book'
  },
  {
    id: 'Minimalist',
    name: 'Hugo Minimalist Scaffolding',
    badge: 'Lightweight',
    author: 'driftwood-cms',
    description: 'Barebones, clean semantic HTML5 markup starter ready for custom Tailwind or vanilla CSS styling.',
    category: 'landing',
    features: ['Zero Bloat', 'Pure HTML5 / Semantic', 'Instant Build (<15ms)', 'Minimal Config', 'Clean Archetypes'],
    recommendedHugo: 'v0.119.0 Standard',
    previewGradient: 'from-slate-500/20 via-gray-500/10 to-transparent',
    avatarColor: '#64748b',
    iconName: 'global'
  }
];

export const DEMO_CONNECTED_WEBSITES: ConnectedWebsite[] = [
  {
    id: 'site-papermod-blog',
    name: 'papermod-journal',
    description: 'Engineering blog deployed via GitHub Pages.',
    theme: 'PaperMod',
    hugoVersion: 'v0.124.0 Extended',
    releaseVersion: 'v2.1.0',
    commitSha: 'f7a1b8c',
    status: 'online',
    statusCode: 200,
    latencyMs: 32,
    liveUrl: 'https://hugo-publisher.github.io/my-hugo-site',
    storageMode: 'github',
    deploymentTarget: 'github_pages',
    repository: {
      owner: 'hugo-publisher',
      name: 'my-hugo-site',
      full_name: 'hugo-publisher/my-hugo-site',
      branch: 'main'
    },
    lastDeployedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    postCount: 4,
    pageCount: 2,
    dataFilesCount: 1,
    mediaCount: 3,
    sslEnabled: true,
    subdomain: 'papermod-journal',
    customDomain: 'journal.developer.dev',
    createdAt: new Date(Date.now() - 86400000 * 45).toISOString()
  },
  {
    id: 'site-docs-knowledgebase',
    name: 'docs-knowledgebase',
    description: 'Architecture documentation and API guide on GitHub Pages.',
    theme: 'Hugo Book',
    hugoVersion: 'v0.128.0 Extended',
    releaseVersion: 'v1.8.4',
    commitSha: 'd93e412',
    status: 'online',
    statusCode: 200,
    latencyMs: 44,
    liveUrl: 'https://hugo-publisher.github.io/docs-knowledgebase',
    storageMode: 'github',
    deploymentTarget: 'github_pages',
    repository: {
      owner: 'hugo-publisher',
      name: 'docs-knowledgebase',
      full_name: 'hugo-publisher/docs-knowledgebase',
      branch: 'master'
    },
    lastDeployedAt: new Date(Date.now() - 1000 * 60 * 60 * 3).toISOString(),
    postCount: 12,
    pageCount: 5,
    dataFilesCount: 3,
    mediaCount: 8,
    sslEnabled: true,
    subdomain: 'docs-knowledgebase',
    customDomain: 'docs.team.internal',
    createdAt: new Date(Date.now() - 86400000 * 30).toISOString()
  },
  {
    id: 'site-blowfish-showcase',
    name: 'blowfish-showcase',
    description: 'Portfolio & projects showcase built locally with Hugo Extended.',
    theme: 'Blowfish',
    hugoVersion: 'v0.126.1 Extended',
    releaseVersion: 'v1.2.0',
    commitSha: 'c45e990',
    status: 'online',
    statusCode: 200,
    latencyMs: 12,
    liveUrl: 'http://localhost:1313',
    storageMode: 'local',
    deploymentTarget: 'local',
    lastDeployedAt: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
    postCount: 6,
    pageCount: 3,
    dataFilesCount: 2,
    mediaCount: 5,
    sslEnabled: false,
    subdomain: 'blowfish-showcase',
    createdAt: new Date(Date.now() - 86400000 * 14).toISOString()
  }
];

class WebsiteService {
  constructor() {
    this.migrateLegacyStorage();
  }

  private migrateLegacyStorage(): void {
    if (typeof window === 'undefined') return;
    try {
      const current = localStorage.getItem(STORAGE_KEY_SITES);
      const legacy = localStorage.getItem(LEGACY_STORAGE_KEY_SITES);
      if (!current && legacy) {
        localStorage.setItem(STORAGE_KEY_SITES, legacy);
      }
    } catch {
      // Ignore storage migration errors
    }
  }

  getWebsites(allowDemoFallback = true): ConnectedWebsite[] {
    if (typeof window === 'undefined') return allowDemoFallback ? DEMO_CONNECTED_WEBSITES : [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY_SITES);
      if (!raw) {
        return allowDemoFallback ? DEMO_CONNECTED_WEBSITES : [];
      }
      const parsed: ConnectedWebsite[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed;
      }
      return allowDemoFallback ? DEMO_CONNECTED_WEBSITES : [];
    } catch {
      return allowDemoFallback ? DEMO_CONNECTED_WEBSITES : [];
    }
  }

  seedDemoWebsitesIfEmpty(): ConnectedWebsite[] {
    const existing = this.getWebsites(false);
    if (existing.length > 0) return existing;
    this.saveWebsites(DEMO_CONNECTED_WEBSITES);
    this.setActiveWebsiteId(DEMO_CONNECTED_WEBSITES[0].id);
    return DEMO_CONNECTED_WEBSITES;
  }

  getWebsite(id: string): ConnectedWebsite | undefined {
    return this.getWebsites(true).find((w) => w.id === id);
  }

  getActiveWebsiteId(): string {
    if (typeof window === 'undefined') return DEMO_CONNECTED_WEBSITES[0].id;
    return localStorage.getItem(STORAGE_KEY_ACTIVE_WEBSITE) || this.getWebsites(true)[0]?.id || '';
  }

  setActiveWebsiteId(id: string): void {
    if (typeof window === 'undefined') return;
    localStorage.setItem(STORAGE_KEY_ACTIVE_WEBSITE, id);
  }

  getActiveWebsite(): ConnectedWebsite {
    const activeId = this.getActiveWebsiteId();
    const list = this.getWebsites(true);
    return list.find((w) => w.id === activeId) || list[0] || DEMO_CONNECTED_WEBSITES[0];
  }

  addOrUpdateWebsite(site: ConnectedWebsite): ConnectedWebsite {
    const sites = this.getWebsites(false);
    const idx = sites.findIndex((s) => s.id === site.id);
    if (idx >= 0) {
      sites[idx] = site;
    } else {
      sites.unshift(site);
    }
    this.saveWebsites(sites);
    this.setActiveWebsiteId(site.id);
    return site;
  }

  createWebsite(
    input: CreateWebsiteInput,
    options?: {
      repoOwner?: string;
      repoName?: string;
      repoBranch?: string;
      liveUrlOverride?: string;
    }
  ): ConnectedWebsite {
    const slug =
      input.subdomain
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'my-hugo-site';
    const id = `site-${slug}-${Math.random().toString(36).substring(2, 6)}`;

    let liveUrl = options?.liveUrlOverride || `http://localhost:1313`;
    if (!options?.liveUrlOverride) {
      if (input.deploymentTarget === 'github_pages') {
        liveUrl = `https://${options?.repoOwner || 'user'}.github.io/${options?.repoName || slug}`;
      } else if (input.deploymentTarget === 'local') {
        liveUrl = `http://localhost:1313`;
      }
    }

    const newSite: ConnectedWebsite = {
      id,
      name: input.name.trim(),
      description: input.description?.trim() || '',
      theme: input.theme || 'PaperMod',
      hugoVersion: input.hugoVersion || 'v0.128.0 Extended',
      releaseVersion: 'v1.0.0',
      commitSha: 'initial',
      status: 'online',
      statusCode: 200,
      liveUrl,
      storageMode: input.storageMode,
      deploymentTarget: input.deploymentTarget,
      repository:
        input.storageMode === 'github'
          ? {
              owner: options?.repoOwner || 'user',
              name: options?.repoName || slug,
              full_name: `${options?.repoOwner || 'user'}/${options?.repoName || slug}`,
              branch: options?.repoBranch || 'main'
            }
          : undefined,
      lastDeployedAt: new Date().toISOString(),
      postCount: 1,
      pageCount: 1,
      dataFilesCount: 1,
      mediaCount: 0,
      sslEnabled: liveUrl.startsWith('https://'),
      subdomain: slug,
      createdAt: new Date().toISOString()
    };

    return this.addOrUpdateWebsite(newSite);
  }

  updateWebsite(id: string, updates: Partial<ConnectedWebsite>): ConnectedWebsite {
    const sites = this.getWebsites(false);
    const idx = sites.findIndex((s) => s.id === id);
    if (idx === -1) {
      throw new Error(`Website with ID "${id}" not found`);
    }

    const updated = {
      ...sites[idx],
      ...updates
    };
    sites[idx] = updated;
    this.saveWebsites(sites);
    return updated;
  }

  deleteWebsite(id: string): void {
    const sites = this.getWebsites(false).filter((s) => s.id !== id);
    this.saveWebsites(sites);
    if (this.getActiveWebsiteId() === id && sites.length > 0) {
      this.setActiveWebsiteId(sites[0].id);
    }
  }

  clearAllWebsites(): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(STORAGE_KEY_SITES);
    localStorage.removeItem(LEGACY_STORAGE_KEY_SITES);
    localStorage.removeItem(STORAGE_KEY_ACTIVE_WEBSITE);
  }

  saveWebsites(sites: ConnectedWebsite[]): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY_SITES, JSON.stringify(sites));
    } catch (e) {
      console.warn('Failed to save driftwood_sites to localStorage:', e);
    }
  }
}

export const websiteService = new WebsiteService();
