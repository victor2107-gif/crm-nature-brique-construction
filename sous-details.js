// =============================================================
//  CRM NBC — Module « Sous-détails des prix » (bibliothèque du déboursé sec)
//  Enregistré dans Firestore : parametres/bibliotheque (modifiable par l'administrateur)
// =============================================================
import { db } from "./firebase-config.js";
import { doc, getDoc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { etat, $, echap, nombre, fcfa, toast, estAdmin, publier } from "./commun.js";
import { BIBLIO_DEFAUT, TYPES_CAHIER, deboursOuvrage, prixVente } from "./calculs-chantier.js";

const CATEGORIES = ["Matériau", "Matériel", "Main-d'œuvre", "Divers"];
const UNITES = ["u", "kg", "t", "m", "ml", "m²", "m³", "l", "sac", "sachet", "pied", "ens", "ff", "j", "h"];
const LOTS = ["Installation de chantier", "Terrassement", "Fondations", "Gros œuvre – Béton armé", "Gros œuvre – Maçonnerie",
  "Élévation en briques de terre cuite", "Charpente – Couverture", "Enduits – Peinture", "Revêtements de sols et murs", "VRD – Aménagements extérieurs"];

let brouillon = null;   // copie modifiable
let modifie = false;
const lireNombre = (v) => Number(String(v).replace(/\s/g, "").replace(",", ".")) || 0;

export async function chargerBibliotheque() {
  try {
    const s = await getDoc(doc(db, "parametres", "bibliotheque"));
    etat.biblio = s.exists() && s.data().ouvrages?.length ? s.data() : structuredClone(BIBLIO_DEFAUT);
    etat.biblioEnregistree = s.exists();
  } catch {
    etat.biblio = structuredClone(BIBLIO_DEFAUT);
    etat.biblioEnregistree = false;
  }
  publier("biblio");
}

export function initSousDetails() {
  brouillon = structuredClone(etat.biblio);
  rendre();
  const v = $("vue-sousdetails");
  v.addEventListener("input", surSaisie);
  v.addEventListener("change", surSaisie);
  v.addEventListener("click", surClic);
}

export const sousDetailsModifies = () => modifie;

function rendre() {
  const b = brouillon, ro = !estAdmin(), dis = ro ? "disabled" : "";
  const R = Object.fromEntries(b.ressources.map(r => [r.id, r]));
  const optRes = (sel) => b.ressources.map(r => `<option value="${r.id}" ${r.id === sel ? "selected" : ""}>${echap(r.nom)} (${echap(r.unite)})</option>`).join("");
  const optListe = (liste, sel) => [...new Set([...liste, sel].filter(Boolean))].map(u => `<option ${u === sel ? "selected" : ""}>${echap(u)}</option>`).join("");

  $("vue-sousdetails").innerHTML = `
    <div class="entete">
      <div><h1>Sous-détails des prix</h1>
        <p class="sous-titre">Prix de base, recettes des ouvrages et déboursé sec. Les DQE utilisent ces prix (prix de vente = déboursé sec × K).</p></div>
      ${ro ? "" : `<div class="boutons">
        <button class="btn secondaire" data-act="defaut">Rétablir les valeurs du fichier Excel</button>
        <button class="btn" data-act="enregistrer">Enregistrer</button></div>`}
    </div>
    ${ro ? `<p class="aide">Seul un administrateur peut modifier les sous-détails.</p>` : ""}
    ${!etat.biblioEnregistree && !ro ? `<p class="aide">Valeurs reprises de « Sous-détails des Prix Unitaire.xls ». Cliquez sur « Enregistrer » pour les fixer dans le CRM.</p>` : ""}

    <div class="panneau">
      <h2>Coefficient de vente K</h2>
      <div class="grille3">
        <div class="champ"><label>K (prix de vente = déboursé sec × K)</label>
          <input type="number" step="0.01" min="1" data-k value="${b.coefK}" ${dis}></div>
        <div class="champ"><label>Majoration correspondante</label>
          <input value="${Math.round((b.coefK - 1) * 1000) / 10} %" disabled data-majo></div>
      </div>
    </div>

    <div class="panneau">
      <h2>Prix de base (matériaux, matériel, main-d'œuvre)</h2>
      <div style="overflow-x:auto"><table class="table-lignes">
        <thead><tr><th>Désignation</th><th style="width:110px">Unité</th><th style="width:150px">Catégorie</th>
          <th style="width:140px">Prix unitaire (FCFA)</th>${ro ? "" : `<th style="width:36px"></th>`}</tr></thead>
        <tbody>${b.ressources.map((r, i) => `<tr>
          <td><input data-r="${i}" data-f="nom" value="${echap(r.nom)}" ${dis}></td>
          <td><select data-r="${i}" data-f="unite" ${dis}>${optListe(UNITES, r.unite)}</select></td>
          <td><select data-r="${i}" data-f="categorie" ${dis}>${optListe(CATEGORIES, r.categorie)}</select></td>
          <td><input type="number" step="any" min="0" data-r="${i}" data-f="pu" value="${r.pu}" ${dis}></td>
          ${ro ? "" : `<td><button class="btn-x" title="Supprimer" data-act="suppr-res" data-r="${i}">✕</button></td>`}
        </tr>`).join("")}</tbody>
      </table></div>
      ${ro ? "" : `<button class="btn secondaire petit" data-act="ajout-res" style="margin-top:10px">+ Ajouter un prix de base</button>`}
    </div>

    <div class="panneau">
      <h2>Ouvrages (${b.ouvrages.length})</h2>
      <p class="aide" style="margin:0 0 12px">Chaque ouvrage donne les quantités nécessaires pour <strong>1 unité</strong> (1 m³ de béton, 1 m² de mur…).
        « Type dans le cahier » sert à affecter automatiquement les éléments importés d'un cahier des détails.</p>
      ${b.ouvrages.map((o, k) => {
        const ds = deboursOuvrage(o, b);
        return `<details class="ouvrage" data-o="${k}">
          <summary><span class="nom-ouvrage">${echap(o.nom)}</span>
            <span class="chiffres">DS <strong data-ds="${k}">${nombre(ds)}</strong> · Vente <strong data-pv="${k}">${nombre(prixVente(ds, b))}</strong> FCFA / ${echap(o.unite)}</span></summary>
          <div class="grille-ouvrage">
            <div class="champ"><label>Désignation</label><input data-o="${k}" data-f="nom" value="${echap(o.nom)}" ${dis}></div>
            <div class="champ"><label>Unité</label><select data-o="${k}" data-f="unite" ${dis}>${optListe(UNITES, o.unite)}</select></div>
            <div class="champ"><label>Lot du DQE</label><input list="sd-lots" data-o="${k}" data-f="lot" value="${echap(o.lot)}" ${dis}></div>
            <div class="champ"><label>Type dans le cahier</label><select data-o="${k}" data-f="cahier" ${dis}>
              <option value="">—</option>${Object.entries(TYPES_CAHIER).map(([v, t]) => `<option value="${v}" ${v === o.cahier ? "selected" : ""}>${t}</option>`).join("")}</select></div>
          </div>
          <table class="table-lignes">
            <thead><tr><th>Composant</th><th style="width:120px">Quantité</th><th style="width:120px;text-align:right">P.U.</th>
              <th style="width:130px;text-align:right">Montant</th>${ro ? "" : `<th style="width:36px"></th>`}</tr></thead>
            <tbody>${o.composants.map((c, j) => {
              const r = R[c.ressource] || {};
              return `<tr>
                <td><select data-o="${k}" data-c="${j}" data-f="ressource" ${dis}>${optRes(c.ressource)}</select></td>
                <td><input type="number" step="any" min="0" data-o="${k}" data-c="${j}" data-f="quantite" value="${c.quantite}" ${dis}></td>
                <td style="text-align:right">${nombre(r.pu)}</td>
                <td class="montant" data-mc="${k}-${j}">${nombre((Number(c.quantite) || 0) * (Number(r.pu) || 0))}</td>
                ${ro ? "" : `<td><button class="btn-x" data-act="suppr-comp" data-o="${k}" data-c="${j}">✕</button></td>`}
              </tr>`;
            }).join("")}</tbody>
          </table>
          ${ro ? "" : `<div class="lot-pied">
            <button class="btn secondaire petit" data-act="ajout-comp" data-o="${k}">+ Ajouter un composant</button>
            <span><button class="btn secondaire petit" data-act="dupliquer" data-o="${k}">Dupliquer</button>
            <button class="btn danger petit" data-act="suppr-ouvrage" data-o="${k}">Supprimer l'ouvrage</button></span></div>`}
        </details>`;
      }).join("")}
      <datalist id="sd-lots">${LOTS.map(l => `<option value="${echap(l)}">`).join("")}</datalist>
      ${ro ? "" : `<button class="btn secondaire" data-act="ajout-ouvrage" style="margin-top:12px">+ Nouvel ouvrage</button>`}
    </div>`;
}

// Mise à jour légère des chiffres sans tout redessiner (garde le focus)
function majChiffres() {
  const b = brouillon;
  const R = Object.fromEntries(b.ressources.map(r => [r.id, r]));
  b.ouvrages.forEach((o, k) => {
    const ds = deboursOuvrage(o, b);
    const eDs = document.querySelector(`[data-ds="${k}"]`), ePv = document.querySelector(`[data-pv="${k}"]`);
    if (eDs) eDs.textContent = nombre(ds);
    if (ePv) ePv.textContent = nombre(prixVente(ds, b));
    o.composants.forEach((c, j) => {
      const m = document.querySelector(`[data-mc="${k}-${j}"]`);
      if (m) m.textContent = nombre((Number(c.quantite) || 0) * (Number(R[c.ressource]?.pu) || 0));
    });
  });
  const majo = document.querySelector("[data-majo]");
  if (majo) majo.value = `${Math.round((b.coefK - 1) * 1000) / 10} %`;
}

function surSaisie(e) {
  const t = e.target, b = brouillon, f = t.dataset.f;
  if (t.dataset.k !== undefined) { b.coefK = lireNombre(t.value) || 1; }
  else if (t.dataset.r !== undefined && f) {
    const r = b.ressources[Number(t.dataset.r)];
    r[f] = f === "pu" ? lireNombre(t.value) : t.value;
  } else if (t.dataset.o !== undefined && f) {
    const o = b.ouvrages[Number(t.dataset.o)];
    if (t.dataset.c !== undefined) {
      const c = o.composants[Number(t.dataset.c)];
      c[f] = f === "quantite" ? lireNombre(t.value) : t.value;
      if (f === "ressource" && e.type === "change") { modifie = true; return rendreEnGardantOuverts(); }
    } else {
      o[f] = t.value;
      if (f === "nom") { const s = t.closest("details")?.querySelector(".nom-ouvrage"); if (s) s.textContent = t.value; }
    }
  } else return;
  modifie = true;
  majChiffres();
}

function rendreEnGardantOuverts() {
  const ouverts = [...document.querySelectorAll("#vue-sousdetails details[open]")].map(d => d.dataset.o);
  rendre();
  for (const k of ouverts) document.querySelector(`#vue-sousdetails details[data-o="${k}"]`)?.setAttribute("open", "");
}

async function surClic(e) {
  const btn = e.target.closest("[data-act]");
  if (!btn) return;
  const b = brouillon, k = Number(btn.dataset.o);
  switch (btn.dataset.act) {
    case "enregistrer": return enregistrer(btn);
    case "defaut":
      if (!confirm("Remplacer tous les sous-détails par les valeurs du fichier Excel d'origine (K = 1,30) ?")) return;
      brouillon = structuredClone(BIBLIO_DEFAUT); break;
    case "ajout-res": b.ressources.push({ id: "r" + Date.now().toString(36), nom: "", unite: "u", categorie: "Matériau", pu: 0 }); break;
    case "suppr-res": {
      const r = b.ressources[Number(btn.dataset.r)];
      const utilise = b.ouvrages.filter(o => o.composants.some(c => c.ressource === r.id)).map(o => o.nom);
      if (utilise.length) { alert(`« ${r.nom} » est utilisé dans : ${utilise.join(", ")}.\nRetirez-le de ces ouvrages d'abord.`); return; }
      b.ressources.splice(Number(btn.dataset.r), 1); break;
    }
    case "ajout-ouvrage":
      b.ouvrages.push({ id: "o" + Date.now().toString(36), nom: "Nouvel ouvrage", unite: "m³", lot: "", cahier: "", composants: [] });
      modifie = true; rendreEnGardantOuverts();
      document.querySelector(`#vue-sousdetails details[data-o="${b.ouvrages.length - 1}"]`)?.setAttribute("open", "");
      return;
    case "dupliquer":
      b.ouvrages.splice(k + 1, 0, { ...structuredClone(b.ouvrages[k]), id: "o" + Date.now().toString(36), nom: b.ouvrages[k].nom + " (copie)" }); break;
    case "suppr-ouvrage":
      if (!confirm(`Supprimer l'ouvrage « ${b.ouvrages[k].nom} » ?`)) return;
      b.ouvrages.splice(k, 1); break;
    case "ajout-comp": b.ouvrages[k].composants.push({ ressource: b.ressources[0]?.id, quantite: 0 }); break;
    case "suppr-comp": b.ouvrages[k].composants.splice(Number(btn.dataset.c), 1); break;
    default: return;
  }
  modifie = true;
  rendreEnGardantOuverts();
}

async function enregistrer(btn) {
  const b = brouillon;
  if (b.ressources.some(r => !r.nom.trim())) { toast("Chaque prix de base doit avoir une désignation."); return; }
  if (b.ouvrages.some(o => !o.nom.trim())) { toast("Chaque ouvrage doit avoir une désignation."); return; }
  btn.disabled = true;
  try {
    await setDoc(doc(db, "parametres", "bibliotheque"), { ...b, modifieLe: serverTimestamp(), modifiePar: etat.profil.email });
    etat.biblio = structuredClone(b);
    etat.biblioEnregistree = true;
    modifie = false;
    publier("biblio");
    toast("Sous-détails enregistrés.");
    rendreEnGardantOuverts();
  } catch (ex) {
    toast(ex.code === "permission-denied" ? "Action réservée à l'administrateur." : "Erreur : " + ex.message);
  } finally { btn.disabled = false; }
}
