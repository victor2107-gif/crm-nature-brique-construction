// =============================================================
//  CRM NBC — Paramètres de la société (en-tête des documents, taxes, conditions)
// =============================================================
import { db } from "./firebase-config.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { etat, $, toast, estAdmin } from "./commun.js";

const NUMERIQUES = ["tauxTVA", "tauxAIB", "validiteJours"];

export function initParametres() {
  const form = $("form-parametres");
  remplir();
  for (const el of form.elements) if (el.name) el.disabled = !estAdmin();
  $("btn-parametres").hidden = !estAdmin();
  $("info-parametres").textContent = estAdmin()
    ? "Ces informations apparaissent sur tous les DQE et devis imprimés."
    : "Seul un administrateur peut modifier ces paramètres.";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    for (const k in data) data[k] = NUMERIQUES.includes(k) ? Number(data[k]) || 0 : data[k].trim();
    const btn = $("btn-parametres");
    btn.disabled = true;
    try {
      await setDoc(doc(db, "parametres", "societe"), { ...data, modifieLe: serverTimestamp(), modifiePar: etat.profil.email }, { merge: true });
      Object.assign(etat.societe, data);
      toast("Paramètres enregistrés.");
    } catch (ex) {
      toast(ex.code === "permission-denied" ? "Action réservée à l'administrateur." : "Erreur : " + ex.message);
    } finally {
      btn.disabled = false;
    }
  });
}

function remplir() {
  const form = $("form-parametres");
  for (const el of form.elements) if (el.name && etat.societe[el.name] != null) el.value = etat.societe[el.name];
}
