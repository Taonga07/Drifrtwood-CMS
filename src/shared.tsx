export const go = (hash: string) => (location.hash = hash)
export const link = (p: string) => (
  <a className="file-link" href={'#edit/' + encodeURIComponent(p)}>
    {p}
  </a>
)
export const fmtBytes = (n?: number) => (n == null ? '' : n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`)
export const extOf = (p: string) => p.match(/\.[^./]+$/)?.[0].toLowerCase() || ''

