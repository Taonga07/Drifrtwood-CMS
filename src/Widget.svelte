<script lang="ts">
  let {
    label,
    value,
    hint = '',
    onclick,
  }: {
    label: string
    value: string | number
    hint?: string
    onclick?: () => void
  } = $props()
</script>

<button type="button" class="stat-card" {onclick}>
  <div class="stat-label">{label}</div>
  <div class="stat-value">{value}</div>
  {#if hint}
    <div class="muted small" style="margin-top: 4px">{hint}</div>
  {/if}
</button>
