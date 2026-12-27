<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte'

  let {
    label,
    value,
    hint = '',
    icon = undefined,
    onclick,
  }: {
    label: string
    value: string | number
    hint?: string
    icon?: IconName
    onclick?: () => void
  } = $props()
</script>

<button type="button" class="stat-card" {onclick}>
  <div class="spread" style="align-items: center">
    <div class="stat-label">{label}</div>
    {#if icon}
      <span class="muted"><Icon name={icon} size={15} /></span>
    {/if}
  </div>
  <div class="stat-value">{value}</div>
  {#if hint}
    <div class="muted small" style="margin-top: 4px">{hint}</div>
  {/if}
</button>
