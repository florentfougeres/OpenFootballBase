<script lang="ts">
  import { app, t, type Row } from "../lib/app.svelte";
  import { money } from "../lib/format";
  import Logo from "./Logo.svelte";

  // Courbe de valeur d'un joueur dans le temps, à la façon de FotMob : une aire par club aux couleurs du club, le logo à chaque changement de club,
  // et une infobulle (club, date, valeur) au survol, au toucher et au clavier. Un point par saison, à la fin de la saison (ou aujourd'hui pour la saison en cours).
  type Point = { season: string; date: Date; value: number; club: Row | null };
  let { points }: { points: Point[] } = $props();

  let width = $state(0);
  let active = $state<number | null>(null);
  let tipW = $state(240);
  const H = 250, L = 58, R = 14, T = 42, B = 26;
  const DAY = 864e5;

  const HEX = /^#[0-9a-fA-F]{6}$/;
  const lum = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  // Clubs sans couleurs dans la base : on prend la teinte dominante de leur logo (échantillonné sur un petit canevas, hors blanc, noir et transparent).
  let sampled = $state<Record<string, string>>({});
  const clubKey = (club: Row | null) => String(club?.club_qid ?? club?.club ?? "");
  const hasColors = (club: Row | null) => String(club?.club_colors ?? "").split("|").some((c) => HEX.test(c.trim()));
  function sample(key: string, url: string) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 40;
        const cx = cv.getContext("2d", { willReadFrequently: true })!;
        cx.drawImage(img, 0, 0, 40, 40);
        const bins = new Map<string, { w: number; r: number; g: number; b: number }>();
        const d = cx.getImageData(0, 0, 40, 40).data;
        for (let i = 0; i < d.length; i += 4) {
          const [r, g, b, a] = [d[i], d[i + 1], d[i + 2], d[i + 3]];
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          if (a < 200 || mx > 235 && mn > 215 || mx < 40) continue;      // transparent, blanc ou noir
          const sat = (mx - mn) / (mx || 1), k = `${r >> 5}-${g >> 5}-${b >> 5}`, e = bins.get(k) ?? { w: 0, r: 0, g: 0, b: 0 };
          const w = 0.2 + sat;                                             // les teintes vives comptent plus que les gris
          bins.set(k, { w: e.w + w, r: e.r + r * w, g: e.g + g * w, b: e.b + b * w });
        }
        const top = [...bins.values()].sort((x, y) => y.w - x.w)[0];
        if (top) sampled[key] = `rgb(${Math.round(top.r / top.w)}, ${Math.round(top.g / top.w)}, ${Math.round(top.b / top.w)})`;
      } catch { /* canevas teinté (CORS) : on garde la teinte neutre */ }
    };
    img.src = url;
  }
  $effect(() => {
    for (const p of points) {
      const key = clubKey(p.club), url = p.club?.club_logo as string | undefined;
      if (p.club && key && url && !hasColors(p.club) && !(key in sampled)) { sampled[key] = ""; sample(key, url); }
    }
  });
  /** Couleur du club lisible sur fond clair : la première de ses couleurs qui n'est pas trop claire, sinon la teinte de son logo, sinon un gris neutre. */
  const tint = (club: Row | null) => {
    const cs = String(club?.club_colors ?? "").split("|").map((c) => c.trim()).filter((c) => HEX.test(c));
    return cs.find((c) => lum(c) < 0.45) ?? (sampled[clubKey(club)] || "var(--muted)");
  };

  const first = $derived(points[0]?.date ?? new Date());
  const t0 = $derived(first.getTime() - 365 * DAY * 0.6);
  const t1 = $derived((points[points.length - 1]?.date ?? first).getTime() + 30 * DAY);
  const top = $derived.by(() => {
    const m = Math.max(1, ...points.map((p) => p.value)) * 1.04;
    const k = 10 ** Math.floor(Math.log10(m));
    return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((s) => s * k).find((v) => v >= m) ?? m;
  });
  const x = (d: number) => L + ((d - t0) / (t1 - t0)) * Math.max(0, width - L - R);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const grid = $derived([0, 1, 2, 3, 4].map((i) => (top * i) / 4));
  const years = $derived.by(() => {
    const out: number[] = [];
    for (let yr = new Date(t0).getFullYear() + 1; new Date(yr, 0, 1).getTime() < t1; yr++) out.push(yr);
    const every = Math.max(1, Math.ceil(out.length / Math.max(1, Math.floor((width - L - R) / 48))));
    return out.filter((_, i) => (out.length - 1 - i) % every === 0);
  });
  const best = $derived(points.reduce<Point | null>((b, p) => (!b || p.value > b.value ? p : b), null));

  const same = (a: Row | null, b: Row | null) => (a?.club_qid ?? a?.club) === (b?.club_qid ?? b?.club);
  /** Segment de chaque saison : du point précédent à celui-ci, dans les couleurs du club de cette saison. */
  const segs = $derived(points.map((p, i) => {
    const x0 = i ? x(points[i - 1].date.getTime()) : x(p.date.getTime() - 365 * DAY * 0.5), y0 = i ? y(points[i - 1].value) : y(p.value);
    const x1 = x(p.date.getTime()), y1 = y(p.value);
    return { i, color: tint(p.club), area: `M${x0},${y0}L${x1},${y1}L${x1},${y(0)}L${x0},${y(0)}Z`, line: `M${x0},${y0}L${x1},${y1}` };
  }));
  const marks = $derived(points.map((p, i) => ({ p, i })).filter(({ p, i }) => p.club && (i === 0 || !same(p.club, points[i - 1].club))));

  const fmtDate = (d: Date) => d.toLocaleDateString(app.lang, { day: "numeric", month: "short", year: "numeric" });
  const axis = (v: number) => (v === 0 ? "0" : money(v, app.lang).replace(/\s/g, " "));

  function pick(e: PointerEvent) {
    const px = e.clientX - (e.currentTarget as Element).getBoundingClientRect().left;
    let bestI = 0, bestD = Infinity;
    points.forEach((p, i) => { const d = Math.abs(x(p.date.getTime()) - px); if (d < bestD) { bestD = d; bestI = i; } });
    active = bestI;
  }
  function key(e: KeyboardEvent) {
    const n = points.length;
    const to = { ArrowLeft: (active ?? n) - 1, ArrowRight: (active ?? -1) + 1, Home: 0, End: n - 1 }[e.key];
    if (e.key === "Escape") active = null;
    if (to == null) return;
    e.preventDefault();
    active = Math.min(n - 1, Math.max(0, to));
  }
  const spoken = (p: Point) => `${p.club?.club ?? ""} ${fmtDate(p.date)} : ${money(p.value, app.lang)}`;
  const tipLeft = $derived(active == null ? 0 : Math.min(Math.max(x(points[active].date.getTime()), tipW / 2 + 4), Math.max(tipW / 2 + 4, width - tipW / 2 - 4)));
</script>

<div class="relative" bind:clientWidth={width}>
  <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
  <svg {width} height={H} class="block touch-pan-y select-none rounded-xl bg-bg" role="application" aria-label={t("valTitle")} tabindex="0"
    onpointermove={pick} onpointerdown={pick} onpointerleave={(e) => e.pointerType === "mouse" && (active = null)} onkeydown={key} onblur={() => (active = null)}>
    {#if width}
      <defs>
        {#each segs as s (s.i)}
          <linearGradient id="vg{s.i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={s.color} stop-opacity="0.38" /><stop offset="1" stop-color={s.color} stop-opacity="0.02" /></linearGradient>
        {/each}
      </defs>
      {#each grid as g}
        <line x1={L} x2={width - R} y1={y(g)} y2={y(g)} stroke="var(--line)" stroke-width="1" stroke-dasharray={g === 0 ? "" : "3 4"} />
        <text x={L - 8} y={y(g) + 4} text-anchor="end" font-size="11" fill="var(--muted)">{axis(g)}</text>
      {/each}
      {#each years as yr}
        <text x={x(new Date(yr, 0, 1).getTime())} y={H - 7} text-anchor="middle" font-size="11" fill="var(--muted)">{yr}</text>
      {/each}
      {#each segs as s (s.i)}<path d={s.area} fill="url(#vg{s.i})" />{/each}
      {#each segs as s (s.i)}<path d={s.line} fill="none" stroke={s.color} stroke-width="2.5" stroke-linecap="round" />{/each}
      {#if active != null}
        <line x1={x(points[active].date.getTime())} x2={x(points[active].date.getTime())} y1={T - 8} y2={y(0)} stroke="var(--muted)" stroke-width="1" />
        <circle cx={x(points[active].date.getTime())} cy={y(points[active].value)} r="5" fill={tint(points[active].club)} stroke="var(--surface)" stroke-width="2" />
      {/if}
    {/if}
  </svg>
  {#if width}
    {#each marks as { p, i } (i)}
      <span class="pointer-events-none absolute grid -translate-x-1/2 place-items-center rounded-full bg-surface shadow ring-1 ring-line"
        style:left="{x(p.date.getTime())}px" style:top="{Math.max(2, y(p.value) - 34)}px"><Logo club={{ logo_url: p.club?.club_logo, colors_hex: p.club?.club_colors, club_name: p.club?.club }} size={24} /></span>
    {/each}
    {#if active != null}
      {@const p = points[active]}
      <div bind:clientWidth={tipW} class="pointer-events-none absolute top-0 z-10 flex w-max max-w-full -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-2xl bg-surface px-3 py-2 shadow-lg ring-1 ring-line" style:left="{tipLeft}px">
        {#if p.club}<Logo club={{ logo_url: p.club.club_logo, colors_hex: p.club.club_colors, club_name: p.club.club }} size={26} />{/if}
        <span class="leading-tight"><span class="block text-sm font-semibold">{p.club?.club ?? p.season}</span><span class="block text-xs text-muted">{fmtDate(p.date)}</span></span>
        <span class="ml-1 rounded-full bg-fg px-2.5 py-1 text-sm font-bold tabular-nums text-bg">{money(p.value, app.lang)}</span>
      </div>
    {/if}
  {/if}
  <p class="sr-only" aria-live="polite">{active != null ? spoken(points[active]) : ""}</p>
</div>
