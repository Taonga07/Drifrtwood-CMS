import type { DraftBucket } from './types'

// A file is staged when first edited; unstaging it then sticks while you keep typing
export function withDraft(
  { drafts, baseShas, staged }: DraftBucket,
  path: string,
  text: string,
  sha?: string,
) {
  return {
    drafts: { ...drafts, [path]: text },
    baseShas: path in baseShas ? baseShas : { ...baseShas, [path]: sha ?? null },
    staged: path in drafts ? staged : [...staged, path],
  }
}

export function withoutDrafts({ drafts, baseShas, staged }: DraftBucket, paths: string[]) {
  return {
    drafts: Object.fromEntries(Object.entries(drafts).filter(([p]) => !paths.includes(p))),
    baseShas,
    staged: staged.filter((p) => !paths.includes(p)),
  }
}
