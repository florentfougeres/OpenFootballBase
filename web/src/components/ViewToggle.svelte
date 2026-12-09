<script lang="ts" module>
  const ICONS = {
    list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
    cards: "M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z",
    table: "M4 5h16v14H4zM4 10h16M4 15h16M10 5v14",
    timeline: "M4 6h9M8 12h10M12 18h8",
    map: "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2ZM9 4v14M15 6v14",
  };
</script>

<script lang="ts" generics="K extends string">
  // Choix de la façon d'afficher un même contenu (liste, cartes, frise, carte). Volontairement discret : ce ne sont pas des onglets.
  let { items, value, onselect, label }:
    { items: { key: K; label: string; icon: keyof typeof ICONS }[]; value: K; onselect: (k: K) => void; label: string } = $props();
</script>

<div class="inline-flex shrink-0 rounded-xl border border-line bg-surface p-0.5" role="group" aria-label={label}>
  {#each items as it (it.key)}
    <button type="button" class="grid h-9 w-8 place-items-center rounded-[0.6rem] transition sm:size-8 {value === it.key ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}"
      aria-pressed={value === it.key} aria-label={it.label} title={it.label} onclick={() => onselect(it.key)}>
      <svg viewBox="0 0 24 24" class="size-[18px]" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={ICONS[it.icon]} /></svg>
    </button>
  {/each}
</div>
