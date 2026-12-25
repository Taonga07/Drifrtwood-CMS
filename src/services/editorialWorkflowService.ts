export type EditorialStage = 'draft' | 'in_review' | 'ready';

const STORAGE_PREFIX = 'driftwood_editorial_stage_';

function storageKey(siteId: string): string {
  return `${STORAGE_PREFIX}${siteId || 'default'}`;
}

export function getEditorialStages(siteId?: string): Record<string, EditorialStage> {
  if (typeof window === 'undefined' || !siteId) return {};
  try {
    const raw = localStorage.getItem(storageKey(siteId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setEditorialStage(
  siteId: string | undefined,
  itemKey: string,
  stage: EditorialStage
): Record<string, EditorialStage> {
  const current = getEditorialStages(siteId);
  const next = { ...current, [itemKey]: stage };
  if (typeof window !== 'undefined' && siteId) {
    try {
      localStorage.setItem(storageKey(siteId), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function removeEditorialStage(
  siteId: string | undefined,
  itemKey: string
): Record<string, EditorialStage> {
  const current = getEditorialStages(siteId);
  if (!(itemKey in current)) return current;
  const next = { ...current };
  delete next[itemKey];
  if (typeof window !== 'undefined' && siteId) {
    try {
      localStorage.setItem(storageKey(siteId), JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

export function slugifyBranchName(label: string): string {
  const slug = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!slug) return 'cms/draft-' + Date.now().toString(36).slice(-4);
  return slug;
}
