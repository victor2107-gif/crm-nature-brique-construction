// =============================================================
//  CRM NBC — Modules DQE et Devis (listes + éditeur commun)
// =============================================================
import { db } from "./firebase-config.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import {
  etat, ecouter, $, echap, fcfa, dateFr, aujourdhui, toast, naviguer,
  peutEcrire, estAdmin, prochainNumero, totalLots, calculTaxes, enLettres, badgeStatut
} from "./commun.js";
import { creerEditeurLots } from "./editeur-lots.js";
import { imprimer } from "./impression.js";
import { ouvrirImportCahier, ouvrirAjoutOuvrages, rendreMateriaux } from "./cahier.js";

const CONFIG = {
  dqe: {
    collection: "dqe", prefixe: "DQE", nom: "DQE", nomLong: "Détail quantitatif estimatif",
    statuts: ["Brouillon", "Validé"], taxes: false
  },
  devis: {
    collection: "devis", prefixe: "DV", nom: "Devis", nomLong: "Devis",
    statuts: ["Brouillon", "Envoyé", "Accepté", "Refusé"], taxes: true
  }
};

// Document en cours d'édition
let ed = null; // { type, id, data, editeur, modifie }
export const editionOuverte = () => ed !== null;
export const typeEdition = () => ed?.type;

// =============================================================
//  Listes
// =============================================================
export function initDocuments() {
  for (const type of ["dqe", "devis"]) {
    ecouter(type, () => rendreListe(type));
    $(`recherche-${type}`).addEventListener("input", () => rendreListe(type));
    $(`filtre-${type}`).addEventListener("change", () => rendreListe(type));
    $(`nouveau-${type}`).hidden = !peutEcrire();
    $(`nouveau-${type}`).onclick = () => ouvrirEditeur(type, null);
    $(`liste-${type}`).addEventListener("click", (e) => actionListe(type, e));
  }
  ecouter("clients", () => { rendreListe("dqe"); rendreListe("devis"); });
  // Champs de l'en-tête et des taxes : un seul écouteur pour toutes les éditions
  $("vue-edition").addEventListener("input", (e) => {
    if (!ed || e.target.closest("#ed-lots")) return;
    ed.modifie = true; majTotaux();
  });
}

function montantAffiche(type, d) {
  return type === "devis" ? (d.totalTTC ?? calculTaxes(d).ttc) : (d.totalHT ?? totalLots(d.lots));
}

function rendreListe(type) {
  const cfg = CONFIG[type];
  const txt = $(`recherche-${type}`).value.trim().toLowerCase();
  const statut = $(`filtre-${type}`).value;
  const liste = etat[type].filter(d => {
    if (statut && (d.statut || "Brouillon") !== statut) return false;
    if (!txt) return true;
    return [d.numero, d.objet, d.clientNom, d.lieu].some(v => String(v || "").toLowerCase().includes(txt));
  });
  $(`nb-${type}`).textContent = `${liste.length} ${cfg.nom.toLowerCase()} affiché(s) sur ${etat[type].length}`;
  $(`liste-${type}`).innerHTML = liste.length ? liste.map(d => `
    <tr>
      <td><strong>${echap(d.numero || "—")}</strong></td>
      <td>${echap(d.objet)}${d.dqeNumero ? `<br><small style="color:var(--gris)">depuis ${echap(d.dqeNumero)}</small>` : ""}</td>
      <td>${echap(d.clientNom)}</td>
      <td class="masque-mobile">${dateFr(d.date)}</td>
      <td style="text-align:right;white-space:nowrap">${fcfa(montantAffiche(type, d))}</td>
      <td>${badgeStatut(d.statut)}</td>
      <td><div class="actions">
        <button class="btn secondaire petit" data-ouvrir="${d.id}">Ouvrir</button>
        <button class="btn secondaire petit" data-imprimer="${d.id}">Imprimer</button>
        ${type === "dqe" && peutEcrire() ? `<button class="btn petit" data-vers-devis="${d.id}">→ Devis</button>` : ""}
        ${estAdmin() ? `<button class="btn danger petit" data-supprimer="${d.id}">Supprimer</button>` : ""}
      </div></td>
    </tr>`).join("")
    : `<tr><td colspan="7" class="vide">${etat[type].length ? "Aucun résultat." : `Aucun ${cfg.nom.toLowerCase()} pour l'instant.`}</td></tr>`;
}

async function actionListe(type, e) {
  const b = e.target.closest("button");
  if (!b) return;
  const trouver = (id) => etat[type].find(x => x.id === id);
  if (b.dataset.ouvrir) ouvrirEditeur(type, trouver(b.dataset.ouvrir));
  if (b.dataset.imprimer) imprimerDoc(type, trouver(b.dataset.imprimer));
  if (b.dataset.versDevis) creerDevisDepuisDqe(trouver(b.dataset.versDevis));
  if (b.dataset.supprimer) {
    const d = trouver(b.dataset.supprimer);
    if (!confirm(`Supprimer définitivement ${CONFIG[type].nom.toLowerCase()} ${d.numero} ?`)) return;
    try { await deleteDoc(doc(db, CONFIG[type].collection, d.id)); toast("Supprimé."); }
    catch (ex) { toast("Suppression refusée : " + ex.message); }
  }
}

function imprimerDoc(type, d) {
  imprimer({ type, d, societe: etat.societe, client: etat.clients.find(c => c.id === d.clientId) });
}

// =============================================================
//  Création d'un devis à partir d'un DQE
// =============================================================
function creerDevisDepuisDqe(dqe) {
  if (!dqe?.id) { toast("Enregistrez d'abord le DQE."); return; }
  const deja = etat.devis.filter(v => v.dqeId === dqe.id);
  if (deja.length && !confirm(`Un devis existe déjà pour ce DQE (${deja.map(v => v.numero).join(", ")}). En créer un nouveau ?`)) return;
  ouvrirEditeur("devis", {
    objet: dqe.objet, clientId: dqe.clientId, clientNom: dqe.clientNom, lieu: dqe.lieu,
    lots: structuredClone(dqe.lots || []), dqeId: dqe.id, dqeNumero: dqe.numero
  }, true);
}

// =============================================================
//  Éditeur (DQE ou devis)
// =============================================================
function valeursParDefaut(type) {
  const s = etat.societe;
  const base = { objet: "", clientId: "", clientNom: "", lieu: "", date: aujourdhui(), statut: "Brouillon", notes: "", lots: [] };
  if (type === "devis") Object.assign(base, {
    validite: s.validiteJours, appliquerTVA: true, appliquerAIB: true,
    tauxTVA: s.tauxTVA, tauxAIB: s.tauxAIB, conditions: s.conditions
  });
  return base;
}

function ouvrirEditeur(type, data, nouveauDepuisModele = false) {
  const cfg = CONFIG[type];
  const existant = data?.id && !nouveauDepuisModele;
  const d = { ...valeursParDefaut(type), ...(data || {}) };
  if (!existant) delete d.id;
  const ro = !peutEcrire();
  const dis = ro ? "disabled" : "";

  const optionsClients = [`<option value="">— Choisir un client —</option>`]
    .concat(etat.clients.map(c => `<option value="${c.id}" ${c.id === d.clientId ? "selected" : ""}>${echap(c.nom)}${c.ville ? " — " + echap(c.ville) : ""}</option>`));
  if (d.clientId && !etat.clients.some(c => c.id === d.clientId))
    optionsClients.push(`<option value="${echap(d.clientId)}" selected>${echap(d.clientNom)} (supprimé)</option>`);

  $("vue-edition").innerHTML = `
    <div class="entete">
      <div>
        <h1>${existant ? cfg.nom + " " + echap(d.numero) : "Nouveau " + cfg.nom.toLowerCase()}</h1>
        <p class="sous-titre">${cfg.nomLong}${existant ? "" : " — le numéro sera attribué à l'enregistrement"}${d.dqeNumero ? ` — établi à partir du ${echap(d.dqeNumero)}` : ""}</p>
      </div>
      <div class="boutons">
        <button class="btn secondaire" id="ed-retour">← Retour</button>
        <button class="btn secondaire" id="ed-imprimer">Imprimer</button>
        ${type === "dqe" && !ro ? `<button class="btn secondaire" id="ed-vers-devis">Créer le devis →</button>` : ""}
        ${ro ? "" : `<button class="btn" id="ed-enregistrer">Enregistrer</button>`}
      </div>
    </div>

    <div class="panneau">
      <div class="grille3">
        <div class="champ" style="grid-column:span 2"><label>Objet / projet *</label>
          <input id="ed-objet" value="${echap(d.objet)}" placeholder="Ex. Construction d'une villa R+1 en briques de terre cuite" ${dis}></div>
        <div class="champ"><label>Client *</label><select id="ed-client" ${dis}>${optionsClients.join("")}</select></div>
        <div class="champ"><label>Lieu des travaux</label><input id="ed-lieu" value="${echap(d.lieu)}" ${dis}></div>
        <div class="champ"><label>Date</label><input id="ed-date" type="date" value="${echap(d.date)}" ${dis}></div>
        <div class="champ"><label>Statut</label><select id="ed-statut" ${dis}>
          ${cfg.statuts.map(s => `<option ${s === d.statut ? "selected" : ""}>${s}</option>`).join("")}</select></div>
        ${cfg.taxes ? `<div class="champ"><label>Validité (jours)</label><input id="ed-validite" type="number" min="1" value="${echap(d.validite)}" ${dis}></div>` : ""}
      </div>
    </div>

    ${type === "dqe" && !ro ? `<div class="barre-outils outils-dqe">
      <button class="btn" id="ed-import-cahier">📥 Importer un cahier des détails</button>
      <button class="btn secondaire" id="ed-ajout-ouvrages">🧮 Ajouter des ouvrages du sous-détail</button>
      <span class="aide" style="margin:auto 0">Prix calculés depuis le déboursé sec × K (menu « Sous-détails des prix »).</span>
    </div>` : ""}
    <div id="ed-lots"></div>
    <div id="ed-materiaux"></div>

    <div class="panneau totaux">
      ${cfg.taxes ? `
        <div class="taxes">
          <label class="case"><input type="checkbox" id="ed-tva" ${d.appliquerTVA ? "checked" : ""} ${dis}> Appliquer la TVA
            <input type="number" step="any" id="ed-taux-tva" value="${echap(d.tauxTVA)}" ${dis}> %</label>
          <label class="case"><input type="checkbox" id="ed-aib" ${d.appliquerAIB ? "checked" : ""} ${dis}> Appliquer l'AIB
            <input type="number" step="any" id="ed-taux-aib" value="${echap(d.tauxAIB)}" ${dis}> %</label>
        </div>` : "<div></div>"}
      <table class="table-totaux" id="ed-totaux"></table>
    </div>
    <p class="en-lettres" id="ed-lettres"></p>

    <div class="panneau">
      ${cfg.taxes ? `<div class="champ"><label>Conditions (imprimées sur le devis)</label>
        <textarea id="ed-conditions" rows="4" ${dis}>${echap(d.conditions)}</textarea></div>` : ""}
      <div class="champ"><label>Observations</label><textarea id="ed-notes" rows="2" ${dis}>${echap(d.notes)}</textarea></div>
    </div>`;

  ed = { type, id: existant ? d.id : null, data: d, modifie: !existant && !!data, editeur: null };
  ed.editeur = creerEditeurLots($("ed-lots"), d.lots, {
    lectureSeule: ro,
    onChange: () => { ed.modifie = true; majTotaux(); }
  });

  $("ed-retour").onclick = () => fermerEditeur();
  $("ed-imprimer").onclick = () => imprimerDoc(type, { ...lireFormulaire(), numero: ed.data.numero });
  if ($("ed-enregistrer")) $("ed-enregistrer").onclick = enregistrer;
  if ($("ed-import-cahier")) $("ed-import-cahier").onclick = () => ouvrirImportCahier(ed.editeur.ajouterLignes);
  if ($("ed-ajout-ouvrages")) $("ed-ajout-ouvrages").onclick = () => ouvrirAjoutOuvrages(ed.editeur.ajouterLignes);
  if ($("ed-vers-devis")) $("ed-vers-devis").onclick = async () => {
    if (!ed.id || ed.modifie) { const ok = await enregistrer(); if (!ok) return; }
    creerDevisDepuisDqe(etat.dqe.find(x => x.id === ed.id) || { ...ed.data, id: ed.id });
  };

  majTotaux();
  naviguer("edition");
  window.scrollTo(0, 0);
}

function lireFormulaire() {
  const type = ed.type;
  const sel = $("ed-client");
  const d = {
    objet: $("ed-objet").value.trim(),
    clientId: sel.value,
    clientNom: sel.value ? sel.options[sel.selectedIndex].text.replace(/ — .*$/, "").replace(/ \(supprimé\)$/, "") : "",
    lieu: $("ed-lieu").value.trim(),
    date: $("ed-date").value,
    statut: $("ed-statut").value,
    notes: $("ed-notes").value.trim(),
    lots: ed.editeur.getLots()
  };
  if (ed.data.dqeId) { d.dqeId = ed.data.dqeId; d.dqeNumero = ed.data.dqeNumero; }
  if (type === "devis") Object.assign(d, {
    validite: Number($("ed-validite").value) || null,
    appliquerTVA: $("ed-tva").checked,
    appliquerAIB: $("ed-aib").checked,
    tauxTVA: Number($("ed-taux-tva").value) || 0,
    tauxAIB: Number($("ed-taux-aib").value) || 0,
    conditions: $("ed-conditions").value.trim()
  });
  return d;
}

function majTotaux() {
  if (!ed) return;
  const d = lireFormulaire();
  clearTimeout(majTotaux._t);
  majTotaux._t = setTimeout(() => { if (ed) rendreMateriaux($("ed-materiaux"), d.lots, d.objet || "DQE"); }, 250);
  if (ed.type === "devis") {
    const t = calculTaxes(d);
    $("ed-totaux").innerHTML = `
      <tr><td>Total HT</td><td>${fcfa(t.ht)}</td></tr>
      ${d.appliquerTVA ? `<tr><td>TVA (${d.tauxTVA} %)</td><td>${fcfa(t.tva)}</td></tr>` : ""}
      ${d.appliquerAIB ? `<tr><td>AIB (${d.tauxAIB} %)</td><td>${fcfa(t.aib)}</td></tr>` : ""}
      <tr class="grand"><td>${d.appliquerTVA || d.appliquerAIB ? "Total TTC" : "Total net"}</td><td>${fcfa(t.ttc)}</td></tr>`;
    $("ed-lettres").textContent = `Soit : ${enLettres(t.ttc)} francs CFA.`;
  } else {
    const ht = totalLots(d.lots);
    $("ed-totaux").innerHTML = `<tr class="grand"><td>Montant total estimatif HT</td><td>${fcfa(ht)}</td></tr>`;
    $("ed-lettres").textContent = `Soit : ${enLettres(ht)} francs CFA HT.`;
  }
}

async function enregistrer() {
  const cfg = CONFIG[ed.type];
  const d = lireFormulaire();
  if (!d.objet) { toast("Indiquez l'objet du " + cfg.nom.toLowerCase() + "."); $("ed-objet").focus(); return false; }
  if (!d.clientId) { toast("Choisissez un client."); $("ed-client").focus(); return false; }
  if (!d.lots.some(l => l.lignes.length)) { toast("Ajoutez au moins une ligne."); return false; }

  if (cfg.taxes) { const t = calculTaxes(d); Object.assign(d, { totalHT: t.ht, montantTVA: t.tva, montantAIB: t.aib, totalTTC: t.ttc }); }
  else d.totalHT = totalLots(d.lots);

  const btn = $("ed-enregistrer");
  btn.disabled = true; btn.textContent = "Enregistrement…";
  try {
    if (ed.id) {
      await updateDoc(doc(db, cfg.collection, ed.id), { ...d, modifieLe: serverTimestamp(), modifiePar: etat.profil.email });
    } else {
      d.numero = await prochainNumero(cfg.prefixe);
      const ref = await addDoc(collection(db, cfg.collection), { ...d, creeLe: serverTimestamp(), creePar: etat.profil.email });
      ed.id = ref.id;
      document.querySelector("#vue-edition h1").textContent = `${cfg.nom} ${d.numero}`;
      document.querySelector("#vue-edition .sous-titre").textContent = cfg.nomLong + (d.dqeNumero ? ` — établi à partir du ${d.dqeNumero}` : "");
    }
    ed.data = { ...ed.data, ...d, numero: d.numero || ed.data.numero, id: ed.id };
    ed.modifie = false;
    toast(`${cfg.nom} ${ed.data.numero} enregistré.`);
    return true;
  } catch (ex) {
    toast(ex.code === "permission-denied" ? "Action non autorisée (vérifiez les règles Firestore)." : "Erreur : " + ex.message);
    return false;
  } finally {
    btn.disabled = false; btn.textContent = "Enregistrer";
  }
}

// Quitter l'édition sans naviguer (utilisé par le menu)
export function quitterEdition() {
  if (!ed) return true;
  if (ed.modifie && peutEcrire() && !confirm("Des modifications ne sont pas enregistrées. Quitter quand même ?")) return false;
  ed = null;
  $("vue-edition").innerHTML = "";
  return true;
}

export function fermerEditeur(forcer = false) {
  if (!ed) return true;
  if (!forcer && ed.modifie && peutEcrire() && !confirm("Des modifications ne sont pas enregistrées. Quitter quand même ?")) return false;
  const type = ed.type;
  ed = null;
  $("vue-edition").innerHTML = "";
  naviguer(type);
  return true;
}
