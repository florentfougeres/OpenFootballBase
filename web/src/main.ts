import { mount } from "svelte";
import "./app.css";
import App from "./App.svelte";

// Après un déploiement, un onglet resté ouvert réclame des fichiers de code qui n'existent plus (leur nom change à chaque construction) : on recharge la page.
// Une fois par minute au plus, pour qu'une panne réseau ne boucle pas ; sans stockage de session, on ne recharge pas et l'écran affiche son message d'erreur.
window.addEventListener("vite:preloadError", () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem("reloadedAt")) < 60_000) return;
    sessionStorage.setItem("reloadedAt", String(Date.now()));
    location.reload();
  } catch { /* stockage refusé */ }
});

mount(App,{ target: document.getElementById("app")! });
