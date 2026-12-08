import { t } from "./app.svelte";
import { notify } from "./toast.svelte";

/** Téléphone : la feuille de partage du système ; ailleurs (ou à défaut) le lien est copié. */
export async function shareLink(title: string, url: string) {
  if (!matchMedia("(min-width: 1024px)").matches && typeof navigator.share === "function") {
    try { await navigator.share({ title, url }); return; } catch (e: any) { if (e?.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(url); notify(t("lineupCopied")); } catch { prompt(t("lineupShare"), url); }
}

/** Lien d'une fiche : sa page de partage (`scripts/share-pages.py`), dont l'aperçu porte le nom ; sans elle, l'adresse de la fiche. */
export const pageLink = (share: string | null, route: string) => new URL(share ?? `#/${route}`, location.origin + location.pathname).href;
