<script lang="ts">
  // Graphique d'une carte de statistiques : courbe, colonnes ou colonnes empilées, avec infobulle au survol, au toucher et au clavier.
  // Dessiné à la largeur réelle de la carte : les textes gardent leur taille sur mobile.
  type Series = { name: string; color: string; values: (number | null)[] };
  let { kind, labels, series, fmt, label, ticks = labels, lo = 0, hi, mark = -1, note }: {
    kind: "line" | "bars" | "stack"; labels: string[]; series: Series[]; fmt: (v: number) => string; label: string;
    ticks?: string[]; lo?: number; hi: number; mark?: number; note?: (i: number) => string | null;
  } = $props();

  let width = $state(0);
  let active = $state<number | null>(null);
  const H = 180, L = 36, R = 8, T = 10, B = 22;
  const n = $derived(labels.length);
  const slot = $derived(Math.max(0, width - L - R) / Math.max(1, kind === "line" ? n - 1 : n));
  const x = (i: number) => L + slot * i + (kind === "line" ? 0 : slot / 2);
  const y = (v: number) => T + (H - T - B) * (1 - (v - lo) / (hi - lo || 1));
  const bar = $derived(Math.max(2, Math.min(28, slot - 3)));
  const every = $derived(Math.max(1, Math.ceil(30 / (slot || 30))));       // une graduation tous les 30 px au moins
  const grid = $derived([lo, (lo + hi) / 2, hi]);
  // Une saison sans valeur coupe la courbe : on ne relie pas deux saisons qui ne se suivent pas.
  const segments = (vs: (number | null)[]) => vs.reduce<string[][]>((out, v, i) => { if (v == null) out.push([]); else out[out.length - 1].push(`${x(i)},${y(v)}`); return out; }, [[]]).filter((s) => s.length > 1);
  /** Colonnes empilées : haut et hauteur de chaque part, avec 2 px de fond entre elles. */
  const stacked = (i: number) => {
    let base = lo;
    return series.map((s) => { const v = s.values[i] ?? 0, from = base; base += v; return { color: s.color, top: y(base), h: Math.max(0, y(from) - y(base) - 2) }; });
  };

  function pick(e: PointerEvent) {
    const px = e.clientX - (e.currentTarget as Element).getBoundingClientRect().left - L;
    active = Math.min(n - 1, Math.max(0, kind === "line" ? Math.round(px / (slot || 1)) : Math.floor(px / (slot || 1))));
  }
  function key(e: KeyboardEvent) {
    const to = { ArrowLeft: (active ?? n) - 1, ArrowRight: (active ?? -1) + 1, Home: 0, End: n - 1 }[e.key];
    if (e.key === "Escape") active = null;
    if (to == null) return;
    e.preventDefault();
    active = Math.min(n - 1, Math.max(0, to));
  }
  const spoken = (i: number) => `${labels[i]} : ${series.map((s) => `${series.length > 1 ? `${s.name} ` : ""}${s.values[i] == null ? "-" : fmt(s.values[i]!)}`).join(", ")}`;
</script>

<div class="relative" bind:clientWidth={width}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <svg {width} height={H} class="block touch-pan-y select-none rounded-md" role="application" aria-label={label} tabindex="0"
    onpointermove={pick} onpointerdown={pick} onpointerleave={(e) => e.pointerType === "mouse" && (active = null)} onkeydown={key} onblur={() => (active = null)}>
    {#if width}
      {#each grid as g}
        <line x1={L} x2={width - R} y1={y(g)} y2={y(g)} stroke="var(--line)" stroke-width="1" />
        <text x={L - 6} y={y(g) + 4} text-anchor="end" font-size="11" fill="var(--muted)">{fmt(g)}</text>
      {/each}
      {#each ticks as tk, i}
        {#if (n - 1 - i) % every === 0}<text x={x(i)} y={H - 5} text-anchor="middle" font-size="11" fill={i === mark ? "var(--fg)" : "var(--muted)"} font-weight={i === mark ? 700 : 400}>{tk}</text>{/if}
      {/each}
      {#if kind === "line"}
        {#if active != null}<line x1={x(active)} x2={x(active)} y1={T} y2={H - B} stroke="var(--muted)" stroke-width="1" />{/if}
        {#each series as s}
          {#each segments(s.values) as points}<polyline fill="none" stroke={s.color} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points={points.join(" ")} />{/each}
          {#each s.values as v, i}
            {#if v != null}<circle cx={x(i)} cy={y(v)} r={i === active ? 6 : i === mark ? 5 : 3} fill={i === active || i === mark ? s.color : "var(--surface)"} stroke={i === active || i === mark ? "var(--surface)" : s.color} stroke-width="2" />{/if}
          {/each}
        {/each}
      {:else}
        {#each labels as _, i}
          <g opacity={active == null || active === i ? 1 : 0.4}>
            {#if kind === "stack"}
              {#each stacked(i) as part}<rect x={x(i) - bar / 2} y={part.top} width={bar} height={part.h} rx="2" fill={part.color} />{/each}
            {:else}
              {@const v = series[0].values[i] ?? 0}
              <rect x={x(i) - bar / 2} y={y(v)} width={bar} height={Math.max(0, y(lo) - y(v))} rx="3" fill={series[0].color} />
            {/if}
          </g>
        {/each}
      {/if}
    {/if}
  </svg>
  {#if active != null && active < n}
    <!-- L'infobulle suit le repère et passe de l'autre côté à mi-largeur, pour rester dans la carte. -->
    <div class="pointer-events-none absolute top-0 z-10 w-max max-w-48 rounded-lg border border-line bg-surface px-3 py-2 text-xs shadow-lg"
      style:left={x(active) <= width / 2 ? `${x(active) + 12}px` : null} style:right={x(active) > width / 2 ? `${width - x(active) + 12}px` : null}>
      <div class="font-semibold">{labels[active]}</div>
      {#each series as s}
        <div class="mt-0.5 flex items-center gap-1.5 tabular-nums">
          <span class="size-2 rounded-full" style:background={s.color} aria-hidden="true"></span>
          {#if series.length > 1}<span class="text-muted">{s.name}</span>{/if}
          <span class="ml-auto pl-2 font-bold">{s.values[active] == null ? "-" : fmt(s.values[active]!)}</span>
        </div>
      {/each}
      {#if note?.(active)}<div class="mt-1 text-muted">{note(active)}</div>{/if}
    </div>
  {/if}
  <span class="sr-only" aria-live="polite">{active != null && active < n ? spoken(active) : ""}</span>
</div>
