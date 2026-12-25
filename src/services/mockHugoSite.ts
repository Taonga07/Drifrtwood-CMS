import { HugoFile, HugoConfig, HugoMediaItem, DeploymentWorkflow, HugoDataFile } from '../types';
import { parseHugoFile } from './hugoParser';
import { parseDataFileContent, inferDataFormat } from './dataParser';

export const INITIAL_HUGO_CONFIG: HugoConfig = {
  baseURL: 'https://hugo-jamstack.example.com/',
  title: 'DevCraft - Modern Hugo & GitHub Blog',
  languageCode: 'en-us',
  theme: 'PaperMod',
  paginate: 10,
  path: 'hugo.yaml',
  params: {
    author: 'Alex Rivera',
    description: 'Blazing fast Jamstack blog built with Hugo and GitHub Pages',
    defaultTheme: 'auto',
    ShowReadingTime: true,
    ShowShareButtons: true,
    ShowPostNavLinks: true,
    ShowBreadCrumbs: true,
    ShowCodeCopyButtons: true,
    socialIcons: [
      { name: 'github', url: 'https://github.com' },
      { name: 'twitter', url: 'https://twitter.com' }
    ]
  },
  raw: `baseURL: 'https://hugo-jamstack.example.com/'
title: 'DevCraft - Modern Hugo & GitHub Blog'
languageCode: 'en-us'
theme: 'PaperMod'
paginate: 10

params:
  author: 'Alex Rivera'
  description: 'Blazing fast Jamstack blog built with Hugo and GitHub Pages'
  defaultTheme: 'auto'
  ShowReadingTime: true
  ShowShareButtons: true
  ShowPostNavLinks: true
  ShowBreadCrumbs: true
  ShowCodeCopyButtons: true
`
};

export const INITIAL_HUGO_FILES_RAW: { path: string; raw: string }[] = [
  {
    path: 'content/posts/deploying-hugo-with-github-pages.md',
    raw: `---
title: "Seamless Hugo Site Deployment with GitHub Pages and Actions"
date: 2026-09-08T10:30:00Z
lastmod: 2026-09-11T16:45:00Z
draft: false
tags:
  - hugo
  - github-pages
  - devops
  - jamstack
categories:
  - tutorials
author: "Alex Rivera"
description: "How to connect a GitHub repository with Hugo static generator to GitHub Pages for fast automated deployments."
summary: "GitHub Pages provides simple static delivery straight from your repository. Learn how pushing Markdown triggers automated Hugo builds in seconds."
slug: "deploying-hugo-with-github-pages"
image: "/images/github-pages-architecture.svg"
weight: 1
---

## The Power of Git-First Hugo Publishing

Hugo is renowned as the world's fastest framework for building static websites. Paired with **GitHub** as the source repository and **GitHub Pages** for static hosting, authors experience an unmatched editing and deployment workflow.

{{< notice info >}}
GitHub Actions builds your Hugo configurations in \`hugo.toml\` or \`config.yaml\` cleanly using Hugo v0.125+ Extended.
{{< /notice >}}

### Key Advantages of this Architecture

1. **Git as Single Source of Truth**: All Markdown content, YAML frontmatter, and assets live under version control.
2. **Instant Rollbacks**: If an accidental draft or typo is committed, reverting the git commit restores the previous production build in seconds.
3. **Decoupled Editorial Interface**: Writers and editors use this Ant Design & Lexical CMS interface without touching terminal commands.

### Sample Shortcode Illustration

Here is how Hugo shortcodes allow seamless media and embeds inside your content:

{{< figure src="/images/github-pages-architecture.svg" title="GitHub Pages CI/CD Pipeline" caption="Automated workflow triggers Hugo build on git push" alt="Architecture Diagram" >}}

### Code Configuration

To enable automated deployments, add the following GitHub Actions workflow:

\`\`\`yaml
name: GitHub Pages Deploy
on:
  push:
    branches: [main]
jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Build Hugo
        run: hugo --minify
\`\`\`

Happy publishing with Hugo!
`
  },
  {
    path: 'content/posts/lexical-rich-markdown-editing.md',
    raw: `---
title: "Mastering Lexical for Hugo Markdown Content"
date: 2026-09-10T14:15:00Z
draft: false
tags:
  - lexical
  - react
  - markdown
categories:
  - development
author: "Alex Rivera"
description: "Explore how Lexical editor provides extensible typography, markdown shortcuts, and Hugo shortcode tokens."
summary: "Lexical brings modern rich text mechanics to static site markdown content, bridging the gap between non-technical writers and raw YAML frontmatter."
slug: "mastering-lexical-hugo-markdown"
image: "/images/lexical-editor-hero.svg"
weight: 2
---

## Why Lexical is Built for Markdown CMSs

Traditional textarea editors lack visual cues, while heavy WYSIWYG editors frequently corrupt Markdown AST structures. **Lexical** strikes the ideal balance:

- **Predictable Document State**: Every keystroke maintains valid text node hierarchies.
- **Shortcode Awareness**: Hugo shortcodes like \`{{< figure >}}\` and \`{{< youtube >}}\` are treated cleanly without breaking syntax.
- **Frontmatter Independence**: Metadata remains pristine in YAML/TOML blocks while the editor focuses exclusively on expressive body prose.

### Essential Formatting Shortcuts

You can type standard Markdown syntax directly into the editor:
- \`#\` followed by Space generates a Level 1 Heading
- \`##\` followed by Space generates a Level 2 Heading
- \`>\` followed by Space starts a blockquote
- \`-\` followed by Space starts an unordered list
- \`1.\` followed by Space starts an ordered numbered list

> "The combination of static site performance and interactive editor ergonomics is the future of Jamstack publishing."

### Video Embed Demo

{{< youtube id="dQw4w9WgXcQ" title="Hugo CMS Workflow Showcase" >}}

Lexical makes authoring a joy!
`
  },
  {
    path: 'content/posts/future-of-jamstack-and-static-hosting.md',
    raw: `---
title: "The Future of Static Site Generators and Automated Workflows"
date: 2026-09-12T09:00:00Z
draft: true
tags:
  - jamstack
  - static
  - automation
categories:
  - architecture
author: "Alex Rivera"
description: "How GitHub Actions, OAuth gateways, and Hugo collaborate to provide high security with minimal backend maintenance."
summary: "Draft preview: Examining the convergence of static Hugo builds with automated GitHub workflows for publishing and access control."
slug: "future-of-jamstack-static-hosting"
image: "/images/static-workflow-diagram.svg"
weight: 3
---

## Upcoming Architectural Shift

Static generation is more capable than ever. With automated CI pipelines:
1. Direct GitHub OAuth sign-in for contributors
2. Scoped branch-based review previews
3. Atomic deployments straight from Git

Stay tuned for the full breakdown!
`
  },
  {
    path: 'content/pages/about.md',
    raw: `---
title: "About Our Hugo Publication"
date: 2026-09-01T08:00:00Z
draft: false
tags: []
categories: []
author: "Editorial Team"
description: "Learn about the mission of our publication and the tech stack powering our daily articles."
summary: "About page covering our engineering philosophy, Hugo static site architecture, and automated deployment pipelines."
slug: "about"
layout: "page"
---

## Welcome to DevCraft

DevCraft is an independent engineering journal dedicated to developer ergonomics, static site technology, and high-performance web systems.

### Technology Stack
- **Engine**: Hugo Extended
- **Hosting & CI**: GitHub Pages & GitHub Actions
- **Authentication**: GitHub OAuth
- **Editorial CMS**: React Ant Design + Lexical CMS
- **Source Repository**: GitHub Enterprise / Open Source

For inquiries, reach out via our GitHub repository issues!
`
  },
  {
    path: 'content/pages/editorial-guidelines.md',
    raw: `---
title: "Editorial Guidelines & Archetypes"
date: 2026-09-02T11:00:00Z
draft: false
tags:
  - guidelines
  - style
categories:
  - internal
author: "Lead Editor"
description: "Guidelines for drafting and publishing articles with proper frontmatter formatting."
summary: "Style guide and metadata checklist for technical authors publishing on our Hugo site."
slug: "editorial-guidelines"
layout: "page"
---

## Publishing Checklist for Authors

Before marking a post \`draft: false\`:

1. **Title & Summary**: Keep titles under 60 characters and write a compelling 2-sentence summary.
2. **Tags & Categories**: Use at least 2 relevant tags and exactly 1 primary category.
3. **Hero Image**: Place images in \`/static/images/\` and verify responsive display.
4. **Shortcodes**: Verify syntax on all \`{{< figure >}}\` tags before final commit.
`
  },
  {
    path: 'archetypes/default.md',
    raw: `---
title: "{{ replace .Name "-" " " | title }}"
date: {{ .Date }}
draft: true
tags: []
categories: []
author: "Author Name"
description: ""
summary: ""
image: ""
---

Write your article body here...
`
  },
  {
    path: 'archetypes/post.md',
    raw: `---
title: "{{ replace .Name "-" " " | title }}"
date: {{ .Date }}
draft: true
tags:
  - technical
categories:
  - engineering
author: "Alex Rivera"
description: "Detailed description of the post"
summary: "Short summary for list cards and RSS feed"
image: "/images/default-hero.svg"
weight: 10
---

## Introduction

Start with a strong thesis statement or hook.

### Overview

Explain the key takeaways for the reader.
`
  }
];

export const INITIAL_MEDIA_ITEMS: HugoMediaItem[] = [
  {
    name: 'github-pages-architecture.svg',
    path: 'static/images/github-pages-architecture.svg',
    sha: 'media-sha-01',
    size: 24500,
    url: 'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=800&q=80',
    dimensions: { width: 1200, height: 630 }
  },
  {
    name: 'lexical-editor-hero.svg',
    path: 'static/images/lexical-editor-hero.svg',
    sha: 'media-sha-02',
    size: 18200,
    url: 'https://images.unsplash.com/photo-1542838132-92c53300491e?auto=format&fit=crop&w=800&q=80',
    dimensions: { width: 1200, height: 630 }
  },
  {
    name: 'static-workflow-diagram.svg',
    path: 'static/images/static-workflow-diagram.svg',
    sha: 'media-sha-03',
    size: 31400,
    url: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?auto=format&fit=crop&w=800&q=80',
    dimensions: { width: 1200, height: 630 }
  },
  {
    name: 'hugo-gopher-mascot.png',
    path: 'static/images/hugo-gopher-mascot.png',
    sha: 'media-sha-04',
    size: 42100,
    url: 'https://images.unsplash.com/photo-1618401471353-b98afee0b2eb?auto=format&fit=crop&w=800&q=80',
    dimensions: { width: 800, height: 800 }
  }
];

export const INITIAL_DEPLOYMENTS: DeploymentWorkflow[] = [
  {
    id: 'gh-deploy-89312a',
    source: 'github_actions',
    commitSha: '9e7b41f',
    commitMessage: 'docs(posts): Add GitHub Pages CI/CD architectural tutorial',
    branch: 'main',
    status: 'success',
    startedAt: new Date(Date.now() - 1000 * 60 * 18).toISOString(),
    completedAt: new Date(Date.now() - 1000 * 60 * 17).toISOString(),
    duration: '42s',
    deployUrl: 'https://github.com/hugo-publisher/my-hugo-site/actions',
    logs: [
      'Cloning repository at commit 9e7b41f...',
      'Detected Hugo static site generator (Extended v0.125.0)',
      'Running command: hugo --gc --minify',
      'Start building sites …',
      'hugo v0.125.0-b7470f1a26 linux/amd64',
      'Total in 184 ms: 5 pages, 14 static files, 1 site',
      'Uploading artifacts for GitHub Pages...',
      'Deployment complete!'
    ]
  },
  {
    id: 'gh-deploy-74128f',
    source: 'github_actions',
    commitSha: '3c81d2a',
    commitMessage: 'feat(hugo): configure PaperMod theme params and social icons',
    branch: 'main',
    status: 'success',
    startedAt: new Date(Date.now() - 1000 * 60 * 120).toISOString(),
    completedAt: new Date(Date.now() - 1000 * 60 * 119).toISOString(),
    duration: '38s',
    deployUrl: 'https://github.com/hugo-publisher/my-hugo-site/actions',
    logs: [
      'Cloning repository at commit 3c81d2a...',
      'Detected Hugo configuration hugo.yaml',
      'Running command: hugo --gc --minify',
      'Publishing to GitHub Pages...',
      'Deployment success.'
    ]
  }
];

export function getInitialDemoHugoFiles(): HugoFile[] {
  return INITIAL_HUGO_FILES_RAW.map((item, idx) => {
    return parseHugoFile(item.raw, item.path, `demo-sha-${idx + 1}`);
  });
}

export const INITIAL_DEMO_DATA_FILES_RAW: { path: string; raw: string }[] = [
  {
    path: 'data/team.yaml',
    raw: `- id: alex-rivera
  name: Alex Rivera
  role: Head of Engineering & Core Maintainer
  avatar: https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=240&q=80
  bio: Passionate about static site generators, edge architectures, and developer tooling.
  github: alexrivera
  twitter: alexrivera_dev
- id: sarah-chen
  name: Sarah Chen
  role: Lead Technical Writer & Docs Architect
  avatar: https://images.unsplash.com/photo-1517841905240-472988babdf9?auto=format&fit=crop&w=240&q=80
  bio: Crafting clear technical narratives, API guides, and Hugo theme tutorials.
  github: sarahchen-docs
  twitter: sarah_writer
- id: elena-rostova
  name: Elena Rostova
  role: UI/UX & Design Systems Engineer
  avatar: https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=240&q=80
  bio: Specializes in modern typography, CSS architectures, and accessible components.
  github: elenarostova
  twitter: elena_designs
- id: marcus-vance
  name: Marcus Vance
  role: Build & Release Infrastructure Lead
  avatar: https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=240&q=80
  bio: Scaling automated GitHub Actions pipelines and static Hugo deployments.
  github: mvance-dev
  twitter: mvance_cloud
`
  },
  {
    path: 'data/features.json',
    raw: JSON.stringify([
      {
        id: 'instant-builds',
        title: 'Sub-Second Hugo Generation',
        description: 'Hugo compiles thousands of pages in milliseconds using parallel Go routines.',
        icon: 'ThunderboltOutlined',
        badge: 'Lightning Fast'
      },
      {
        id: 'github-delivery',
        title: 'Automated GitHub Pages',
        description: 'Every commit automatically triggers a clean static build via GitHub Actions.',
        icon: 'GlobalOutlined',
        badge: 'Automated'
      },
      {
        id: 'git-backed',
        title: 'Git Version Control',
        description: 'Full commit history, branches, pull requests, and atomic rollback capabilities.',
        icon: 'BranchesOutlined',
        badge: 'Auditable'
      },
      {
        id: 'structured-data',
        title: 'Decoupled Data Files',
        description: 'Store JSON, YAML, and TOML data in data/ for dynamic template rendering.',
        icon: 'DatabaseOutlined',
        badge: 'Hugo Data API'
      }
    ], null, 2)
  },
  {
    path: 'data/pricing.yaml',
    raw: `- tier: Community
  price: '$0'
  billing: 'Free forever'
  description: 'Perfect for personal Hugo blogs and open-source documentation sites.'
  popular: false
  cta: 'Start Free'
  features:
    - 'Unlimited Hugo static builds'
    - 'GitHub Pages workflows'
    - 'Local browser editing'
    - 'Community Discord & Forum support'
- tier: Professional
  price: '$29'
  billing: 'per month'
  description: 'For growing technical blogs, documentation teams, and digital agencies.'
  popular: true
  cta: 'Deploy Pro'
  features:
    - 'Everything in Community'
    - 'GitHub OAuth team sign-in'
    - 'Branch-based draft workflows'
    - 'Scoped single-repo sharing tokens'
    - 'Custom domains & SSL certificates'
- tier: Enterprise
  price: '$199'
  billing: 'per month'
  description: 'Dedicated CI infrastructure with custom Hugo build plugins and SLA.'
  popular: false
  cta: 'Contact Sales'
  features:
    - 'Everything in Professional'
    - 'Dedicated build runners'
    - '99.99% uptime SLA guarantee'
    - 'Audit logging & SSO integration'
    - 'Dedicated account architect'
`
  },
  {
    path: 'data/testimonials.toml',
    raw: `[[items]]
author = "David Park"
role = "VP of Engineering, StaticFlow"
company = "TechScale Inc"
rating = 5
quote = "Switching from WordPress to Hugo with GitHub Pages cut our monthly infrastructure cost by 90% while keeping every edit versioned in Git."

[[items]]
author = "Clara Dupont"
role = "Developer Advocate"
company = "StaticCraft"
rating = 5
quote = "Being able to edit YAML data files and Markdown posts with visual UI while committing to Git is the dream Jamstack workflow."

[[items]]
author = "Kenji Sato"
role = "Open Source Lead"
company = "DevPulse Tokyo"
rating = 5
quote = "Hugo data files power our event schedules, speaker profiles, and sponsor tiers. The team loves having clean visual editing."
`
  },
  {
    path: 'data/site_meta.yaml',
    raw: `site_name: DevCraft Journal
tagline: Modern Static Site Publishing with Hugo & GitHub
contact_email: editorial@devcraft.io
banner_enabled: true
banner_text: 'Hugo v0.125+ Extended and GitHub Pages continuous deployment active!'
banner_link: 'https://hugo-jamstack.example.com'
footer:
  copyright: '© 2026 DevCraft Journal. Powered by Hugo & GitHub Pages.'
  social_links:
    - platform: GitHub
      url: https://github.com
    - platform: Twitter
      url: https://twitter.com
    - platform: RSS
      url: /index.xml
`
  }
];

export function getInitialDemoDataFiles(): HugoDataFile[] {
  return INITIAL_DEMO_DATA_FILES_RAW.map((item, idx) => {
    const format = inferDataFormat(item.path);
    const { parsed } = parseDataFileContent(item.raw, format);
    const name = item.path.split('/').pop() || item.path;
    return {
      name,
      path: item.path,
      sha: `demo-data-sha-${idx + 1}`,
      size: item.raw.length,
      format,
      parsed,
      raw: item.raw,
      lastModified: new Date(Date.now() - 1000 * 60 * (idx + 1) * 35).toISOString()
    };
  });
}

export const INITIAL_EDITORIAL_BRANCHES = [
  {
    name: 'cms/preview-github-pages-guide',
    title: 'GitHub Pages Publishing Guide',
    associatedFilePath: 'content/posts/deploying-hugo-with-github-pages.md',
    status: 'in_review' as const,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(),
    lastModified: new Date(Date.now() - 1000 * 60 * 25).toISOString(),
    author: 'Alex Rivera',
    previewUrl: 'https://github.com/hugo-publisher/my-hugo-site/tree/cms/preview-github-pages-guide',
    baseBranch: 'main',
    diffSummary: {
      additions: 42,
      deletions: 8
    }
  },
  {
    name: 'cms/preview-hugo-modules-deep-dive',
    title: 'Deep Dive into Hugo Modules & Go Packaging',
    associatedFilePath: 'content/posts/building-responsive-themes-hugo-tailwind.md',
    status: 'draft' as const,
    createdAt: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
    lastModified: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
    author: 'Kenji Sato',
    previewUrl: 'https://github.com/hugo-publisher/my-hugo-site/tree/cms/preview-hugo-modules-deep-dive',
    baseBranch: 'main',
    diffSummary: {
      additions: 19,
      deletions: 3
    }
  }
];

export const INITIAL_COMMIT_HISTORY: any[] = [
  {
    sha: '7a91b2c',
    message: 'docs(posts): update GitHub Pages deployment pipeline guide',
    author: 'Alex Rivera',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
    branch: 'main',
    patch: `@@ -12,4 +12,8 @@
-Hugo builds in 1.2s on CI.
+Hugo builds in 240ms on GitHub Actions with asset hashing enabled.
+Added shortcodes for architecture figures and YouTube walkthroughs.`,
    filesChanged: [
      'content/posts/deploying-hugo-with-github-pages.md',
      'layouts/shortcodes/architecture.html'
    ],
    detailedFiles: [
      {
        filename: 'content/posts/deploying-hugo-with-github-pages.md',
        status: 'modified',
        additions: 4,
        deletions: 1,
        patch: `@@ -12,4 +12,8 @@
-Hugo builds in 1.2s on CI.
+Hugo builds in 240ms on GitHub Actions with asset hashing enabled.
+Added shortcodes for architecture figures and YouTube walkthroughs.`
      },
      {
        filename: 'layouts/shortcodes/architecture.html',
        status: 'added',
        additions: 18,
        deletions: 0,
        patch: `@@ -0,0 +1,18 @@
+<div class="architecture-diagram my-6 p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
+  <div class="flex items-center gap-2 font-mono text-xs text-blue-600 font-semibold mb-2">
+    <span>GitHub Repo</span> &rarr; <span>GitHub Actions</span> &rarr; <span>Static Hugo HTML</span>
+  </div>
+  <p class="text-xs text-slate-500 m-0">Clean static builds straight from Git.</p>
+</div>`
      }
    ],
    stats: {
      total: 23,
      additions: 22,
      deletions: 1
    }
  },
  {
    sha: '3c81d2a',
    message: 'feat(taxonomies): add github-pages and devops tags to frontmatter',
    author: 'Alex Rivera',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
    branch: 'main',
    patch: `@@ -5,3 +5,6 @@
 tags:
   - hugo
+  - github-pages
+  - devops`,
    filesChanged: [
      'content/posts/deploying-hugo-with-github-pages.md',
      'config/_default/taxonomies.toml'
    ],
    detailedFiles: [
      {
        filename: 'content/posts/deploying-hugo-with-github-pages.md',
        status: 'modified',
        additions: 3,
        deletions: 0,
        patch: `@@ -5,3 +5,6 @@
 tags:
   - hugo
+  - github-pages
+  - devops`
      },
      {
        filename: 'config/_default/taxonomies.toml',
        status: 'modified',
        additions: 4,
        deletions: 1,
        patch: `@@ -1,4 +1,7 @@
 [taxonomy]
   tag = "tags"
   category = "categories"
+  series = "series"
+  topic = "topics"`
      }
    ],
    stats: {
      total: 8,
      additions: 7,
      deletions: 1
    }
  },
  {
    sha: '9f14d8b',
    message: 'chore(theme): configure PaperMod dark mode preferences and search index',
    author: 'Elena Rostova',
    avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
    branch: 'main',
    patch: `@@ -22,4 +22,7 @@
 [params]
   defaultTheme = "auto"
   ShowReadingTime = true
+  ShowShareButtons = true
+  ShowCodeCopyButtons = true
+  enableSearch = true`,
    filesChanged: ['config/_default/params.toml'],
    detailedFiles: [
      {
        filename: 'config/_default/params.toml',
        status: 'modified',
        additions: 5,
        deletions: 0,
        patch: `@@ -22,4 +22,7 @@
 [params]
   defaultTheme = "auto"
   ShowReadingTime = true
+  ShowShareButtons = true
+  ShowCodeCopyButtons = true
+  enableSearch = true`
      }
    ],
    stats: {
      total: 5,
      additions: 5,
      deletions: 0
    }
  },
  {
    sha: 'e5f2a1b',
    message: 'content(hugo): initial publication of Jamstack performance benchmark',
    author: 'Alex Rivera',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(),
    branch: 'main',
    patch: `@@ -0,0 +1,40 @@
+---
+title: "Seamless Hugo Site Deployment with GitHub Pages"
+date: 2026-09-08T10:30:00Z
+draft: false
+---
+Hugo Extended is lightning fast.`,
    filesChanged: ['content/posts/deploying-hugo-with-github-pages.md'],
    detailedFiles: [
      {
        filename: 'content/posts/deploying-hugo-with-github-pages.md',
        status: 'added',
        additions: 40,
        deletions: 0,
        patch: `@@ -0,0 +1,40 @@
+---
+title: "Seamless Hugo Site Deployment with GitHub Pages"
+date: 2026-09-08T10:30:00Z
+draft: false
+---
+Hugo Extended is lightning fast.`
      }
    ],
    stats: {
      total: 40,
      additions: 40,
      deletions: 0
    }
  },
  {
    sha: 'b21c44e',
    message: 'feat(editorial): draft static publishing security overview article',
    author: 'Alex Rivera',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 60 * 12).toISOString(),
    branch: 'cms/static-security-guide',
    patch: `@@ -0,0 +1,32 @@
+---
+title: "Static Site Security with GitHub & Hugo"
+date: 2026-09-14T09:15:00Z
+draft: true
+tags:
+  - security
+  - static
+---
+Implementing scoped access tokens and safe branch reviews for static sites.`,
    filesChanged: [
      'content/posts/static-security-guide.md',
      'archetypes/security-post.md'
    ],
    detailedFiles: [
      {
        filename: 'content/posts/static-security-guide.md',
        status: 'added',
        additions: 32,
        deletions: 0,
        patch: `@@ -0,0 +1,32 @@
+---
+title: "Static Site Security with GitHub & Hugo"
+date: 2026-09-14T09:15:00Z
+draft: true
+tags:
+  - security
+  - static
+---
+Implementing scoped access tokens and safe branch reviews for static sites.`
      },
      {
        filename: 'archetypes/security-post.md',
        status: 'added',
        additions: 12,
        deletions: 0,
        patch: `@@ -0,0 +1,12 @@
+---
+title: "{{ replace .Name "-" " " | title }}"
+date: {{ .Date }}
+draft: true
+securityLevel: "standard"
+---`
      }
    ],
    stats: {
      total: 44,
      additions: 44,
      deletions: 0
    }
  },
  {
    sha: 'd48e23f',
    message: 'refactor(layouts): upgrade typography scale and mobile navigation drawer',
    author: 'Sam Chen',
    avatarUrl: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 60 * 36).toISOString(),
    branch: 'preview-redesign',
    patch: `@@ -45,6 +45,12 @@
 <nav class="mobile-drawer hidden md:flex">
+  <button id="nav-toggle" class="p-2 rounded-lg bg-slate-100 dark:bg-slate-800">
+    <span class="sr-only">Toggle navigation</span>
+  </button>
 </nav>`,
    filesChanged: [
      'layouts/partials/header.html',
      'layouts/partials/footer.html'
    ],
    detailedFiles: [
      {
        filename: 'layouts/partials/header.html',
        status: 'modified',
        additions: 14,
        deletions: 4,
        patch: `@@ -45,6 +45,12 @@
 <nav class="mobile-drawer hidden md:flex">
+  <button id="nav-toggle" class="p-2 rounded-lg bg-slate-100 dark:bg-slate-800">
+    <span class="sr-only">Toggle navigation</span>
+  </button>
 </nav>`
      },
      {
        filename: 'layouts/partials/footer.html',
        status: 'modified',
        additions: 6,
        deletions: 2,
        patch: `@@ -12,4 +12,8 @@
 <footer>
-  <p>&copy; 2024 Hugo Blog</p>
+  <p>&copy; 2026 driftwood CMS &bull; Powered by Hugo Extended</p>
 </footer>`
      }
    ],
    stats: {
      total: 26,
      additions: 20,
      deletions: 6
    }
  },
  {
    sha: '8a12c90',
    message: 'test(staging): verify GitHub Pages build workflow cache settings',
    author: 'Alex Rivera',
    avatarUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=200&q=80',
    date: new Date(Date.now() - 1000 * 60 * 60 * 72).toISOString(),
    branch: 'staging',
    patch: `@@ -8,3 +8,7 @@
-    - name: Build Hugo
+    - name: Build Hugo (minified)
+      run: hugo --gc --minify`,
    filesChanged: ['.github/workflows/hugo.yml'],
    detailedFiles: [
      {
        filename: '.github/workflows/hugo.yml',
        status: 'modified',
        additions: 7,
        deletions: 1,
        patch: `@@ -8,3 +8,7 @@
-    - name: Build Hugo
+    - name: Build Hugo (minified)
+      run: hugo --gc --minify`
      }
    ],
    stats: {
      total: 8,
      additions: 7,
      deletions: 1
    }
  }
];

