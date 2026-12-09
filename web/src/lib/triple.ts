/** Gestionnaire de clic « trois fois de suite » (moins de 600 ms entre deux). `MouseEvent.detail` n'est pas fiable au toucher (Safari iOS, Chrome Android),
 *  d'où ce compteur à nous. Le texte ne doit pas être sélectionné par les trois appuis : voir `select-none` sur l'élément. */
export function tripleTap(action: () => void, gap = 600): () => void {
  let n = 0, last = 0;
  return () => {
    const now = Date.now();
    n = now - last < gap ? n + 1 : 1;
    last = now;
    if (n === 3) { n = 0; action(); }
  };
}
