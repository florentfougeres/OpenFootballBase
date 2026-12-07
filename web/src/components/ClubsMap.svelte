<script lang="ts" module>
  export type MapStop = { id: string; lat: number; lon: number; name: string; logo?: string | null; color?: string | null; size: number; badge?: string };

  /** Un trajet en arcs : chaque étape est courbée du même côté, ce qui sépare l'aller du retour. */
  function arcs(points: [number, number][]): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      const cx = (x0 + x1) / 2 - (y1 - y0) * 0.18, cy = (y0 + y1) / 2 + (x1 - x0) * 0.18;
      for (let k = i === 1 ? 0 : 1; k <= 32; k++) {
        const u = k / 32, v = 1 - u;
        out.push([v * v * x0 + 2 * v * u * cx + u * u * x1, v * v * y0 + 2 * v * u * cy + u * u * y1]);
      }
    }
    return out;
  }
</script>

<script lang="ts">
  import { app, t } from "../lib/app.svelte";
  import { STYLE_BARE, isDark, loadMapLibre, watchTheme } from "../lib/maplib";

  // Carte de plusieurs clubs. Sans trajet : les écussons qui se recouvriraient deviennent des points à la couleur du club (ils reprennent leur écusson en zoomant).
  // Avec trajet : tous les écussons, numérotés, nommés quand la place le permet, reliés par des arcs qui s'intensifient avec le temps.
  // La carte n'est qu'une vue : la page qui l'utilise donne la même information en liste.
  let { stops, line = [], selected = null, onselect, label, flush = false }:
    { stops: MapStop[]; line?: [number, number][]; selected?: string | null; onselect?: (id: string) => void; label: string; flush?: boolean } = $props();

  let host: HTMLDivElement | undefined = $state();
  let failed = $state(false);
  let arrange = $state.raw<(() => void) | null>(null);
  // Téléphone : la carte peut prendre tout l'écran. En CSS plutôt qu'avec l'API plein écran, que l'iPhone n'offre pas pour une carte.
  let full = $state(false);
  let current = $state.raw<{ map: any; frame: () => void } | null>(null);
  $effect(() => {
    const c = current, on = full;
    if (!on) return;
    const root = document.documentElement;
    root.style.overflow = "hidden";
    c?.map.cooperativeGestures.disable();                       // plein écran : un seul doigt suffit, il n'y a plus de page à faire défiler
    requestAnimationFrame(() => c?.frame());
    return () => { root.style.overflow = ""; c?.map.cooperativeGestures.enable(); requestAnimationFrame(() => c?.frame()); };
  });

  $effect(() => {
    if (!host) return;
    const el = host, list = stops, path = line, fr = app.lang === "fr";
    let map: any, off = false, io: IntersectionObserver | undefined, unwatch: (() => void) | undefined;

    const start = async () => {
      try {
        const maplibre = await loadMapLibre();
        if (off) return;
        let dark = isDark();
        // Sans trajet et avec beaucoup de clubs, on cadre sur le gros des points (10 % écartés de chaque côté) : quelques clubs lointains
        // ne réduisent plus l'Europe à un paquet d'écussons. Ils restent sur la carte, en dézoomant.
        const bounds = new maplibre.LngLatBounds();
        if (!path.length && list.length > 12) {
          const cut = (v: number[]) => { v.sort((a, b) => a - b); const k = Math.floor(v.length / 10); return [v[k], v[v.length - 1 - k]]; };
          const [w, e] = cut(list.map((s) => s.lon)), [so, no] = cut(list.map((s) => s.lat));
          bounds.extend([w, so]); bounds.extend([e, no]);
        } else for (const s of list) bounds.extend([s.lon, s.lat]);
        // Sur téléphone, le haut est plus dégagé : le bouton plein écran ne doit pas recouvrir un écusson.
        const fit = { padding: { top: window.innerWidth < 640 ? 76 : 44, bottom: 52, left: 44, right: 56 }, maxZoom: 6.5 };
        map = new maplibre.Map({
          container: el, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, cooperativeGestures: true,
          maxZoom: 11, style: dark ? STYLE_BARE.dark : STYLE_BARE.light, bounds, fitBoundsOptions: fit,
          locale: fr
            ? { "CooperativeGesturesHandler.WindowsHelpText": "Ctrl + molette pour zoomer", "CooperativeGesturesHandler.MacHelpText": "⌘ + molette pour zoomer", "CooperativeGesturesHandler.MobileHelpText": "Utilisez deux doigts pour déplacer la carte" }
            : undefined,
        });
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        map.addControl(new maplibre.AttributionControl({ compact: true }), "bottom-right");
        // L'attribution reste repliée sur son « i » (MapLibre l'ouvre au chargement).
        map.once("load", () => { const a = el.querySelector(".maplibregl-ctrl-attrib"); a?.classList.remove("maplibregl-compact-show"); a?.removeAttribute("open"); });

        // Le trajet est reposé à chaque chargement de style (le changement de thème efface les couches ajoutées).
        if (path.length > 1) map.on("style.load", () => {
          const rgb = isDark() ? "47,212,136" : "8,114,69";
          map.addSource("path", { type: "geojson", lineMetrics: true, data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: arcs(path) } } });
          map.addLayer({ id: "path", type: "line", source: "path", layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-width": 2.25, "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, `rgba(${rgb},0.18)`, 1, `rgba(${rgb},0.95)`] } });
        });

        const made = list.map((s) => {
          const pin = document.createElement("button");
          pin.type = "button";
          pin.className = "club-pin";
          pin.style.setProperty("--s", `${s.size}px`);
          pin.style.setProperty("--c", s.color?.split("|")[0].trim() || "#7d8f86");
          const face = document.createElement("span");
          face.className = "club-face";
          if (s.logo) {
            const i = document.createElement("img");
            i.src = s.logo; i.alt = ""; i.loading = "lazy";
            i.onerror = () => { i.remove(); face.classList.add("club-face-plain"); };
            face.append(i);
          } else face.classList.add("club-face-plain");
          pin.append(face);
          const add = (cls: string, text: string) => { const n = document.createElement("span"); n.className = cls; n.textContent = text; pin.append(n); return n; };
          if (s.badge) add("club-badge", s.badge);
          const name = path.length ? add("club-name", s.name) : null;
          pin.title = s.name;
          pin.setAttribute("aria-label", s.badge ? `${s.name}, ${s.badge}` : s.name);
          pin.onclick = () => onselect?.(s.id);
          new maplibre.Marker({ element: pin, anchor: "center" }).setLngLat([s.lon, s.lat]).addTo(map);
          return { s, pin, name };
        });

        // Place disponible : les plus importants d'abord (le club choisi avant tous).
        const place = () => {
          const kept: { x: number; y: number; r: number }[] = [];
          const texts: { x: number; y: number; w: number }[] = [];
          const at = (s: MapStop) => map.project([s.lon, s.lat]) as { x: number; y: number };
          const order = [...made].sort((a, b) => Number(b.s.id === selected) - Number(a.s.id === selected) || b.s.size - a.s.size);
          for (const { s, pin } of order) {
            const p = at(s), r = s.size / 2, on = s.id === selected;
            const dot = !path.length && !on && kept.some((k) => Math.hypot(k.x - p.x, k.y - p.y) < (k.r + r) * 0.92);
            pin.classList.toggle("is-dot", dot);
            pin.classList.toggle("is-on", on);
            if (!dot) kept.push({ x: p.x, y: p.y, r });
          }
          // Nom sous l'écusson, sinon au-dessus, sinon caché (le titre au survol reste).
          for (const { s, name } of order) {
            if (!name) continue;
            const p = at(s), w = s.name.length * 6.4 + 10;
            const free = (y: number) => !texts.some((o) => Math.abs(o.x - p.x) < (o.w + w) / 2 && Math.abs(o.y - y) < 14)
              && !kept.some((k) => (k.x !== p.x || k.y !== p.y) && Math.abs(k.x - p.x) < w / 2 + k.r - 4 && Math.abs(k.y - y) < k.r + 5);
            const below = p.y + s.size / 2 + 10, above = p.y - s.size / 2 - 10;
            const y = free(below) ? below : free(above) ? above : null;
            name.hidden = y == null;
            name.classList.toggle("is-above", y === above);
            if (y != null) texts.push({ x: p.x, y, w });
          }
        };
        map.on("zoomend", place);
        map.on("resize", place);
        arrange = place;
        const m = map;
        current = { map: m, frame: () => { m.resize(); m.fitBounds(bounds, { ...fit, duration: 0 }); place(); } };

        unwatch = watchTheme(() => { const d = isDark(); if (d !== dark) { dark = d; map.setStyle(d ? STYLE_BARE.dark : STYLE_BARE.light, { diff: false }); } });
      } catch (e) {
        console.error(e);
        if (!off) failed = true;
      }
    };

    io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { io?.disconnect(); start(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => { off = true; arrange = null; current = null; full = false; io?.disconnect(); unwatch?.(); map?.remove(); };
  });

  // Placement initial, puis à chaque changement du club choisi, sans reconstruire la carte.
  $effect(() => {
    selected;
    arrange?.();
  });
</script>

<svelte:window onkeydown={(e) => { if (e.key === "Escape") full = false; }} />

<div class="{full ? 'fixed inset-0 z-[100]' : 'relative ' + (flush ? '' : ' rounded-2xl border border-line')} overflow-hidden bg-surface-2" role="region" aria-label={label}>
  <div bind:this={host} class="map-themed map-slim w-full {full ? 'h-dvh' : flush ? 'h-72 sm:h-96' : 'h-80 sm:h-[30rem]'}"></div>
  {#if current}
    <button type="button" class="absolute left-2.5 z-10 grid size-11 place-items-center rounded-xl border border-line bg-surface/95 text-fg shadow-sm active:bg-surface-2 {full ? '' : 'sm:hidden'}"
      style:top="max(0.625rem, env(safe-area-inset-top))" aria-label={full ? t("close") : t("mapFull")} onclick={() => (full = !full)}>
      <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d={full ? "M6 6l12 12M18 6L6 18" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} />
      </svg>
    </button>
  {/if}
  {#if failed}<p class="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted">{t("mapError")}</p>{/if}
</div>
