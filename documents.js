// =============================================================
//  CRM NBC — Modules DQE, Devis et Factures (listes + éditeur commun)
// =============================================================
import { db } from "./firebase-config.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import {
  etat, ecouter, $, echap, fcfa, nombre, dateFr, aujourdhui, toast, naviguer, fenetre, lireNombre,
  peutEcrire, estAdmin, prochainNumero, totalLots, calculTaxes, enLettres, badgeStatut
} from "./commun.js";
import { creerEditeurLots } from "./editeur-lots.js";
import { imprimer } from "./impression.js";
import { ouvrirImportCahier, ouvrirAjoutOuvrages, rendreMateriaux } from "./cahier.js";
import { creerChantierDepuisDevis } from "./chantiers.js";

const CONFIG = {
  dqe: {
    collection: "dqe", prefixe: "DQE", nom: "DQE", nomLong: "Détail quantitatif estimatif",
    statuts: ["Brouillon", "Validé"], taxes: false
  },
  devis: {
    collection: "devis", prefixe: "DV", nom: "Devis", nomLong: "Devis",
    statuts: ["Brouillon", "Envoyé", "Accepté", "Refusé"], taxes: true
  },
  factures: {
    collection: "factures", prefixe: "FA", nom: "Facture", nomLong: "Facture",
    statuts: ["Brouillon", "Émise", "Partiellement payée", "Payée", "Annulée"], taxes: true
  }
};
const TYPES_FACTURE = ["Facture", "Facture d'acompte", "Situation de travaux", "Facture de solde"];
const MODES_PAIEMENT = ["Virement", "Chèque", "Espèces", "Mobile Money", "Autre"];
const nomDoc = (type) => CONFIG[type].nom.toLowerCase();

// ---------- Montants utiles aux autres modules ----------
export const ttcDe = (d) => d.totalTTC ?? calculTaxes(d).ttc;
export const payeDe = (f) => (f.paiements || []).reduce((s, p) => s + (Number(p.montant) || 0), 0);
export const resteDe = (f) => f.statut === "Annulée" ? 0 : Math.max(0, ttcDe(f) - payeDe(f));
export const facturesActives = () => etat.factures.filter(f => f.statut !== "Annulée" && f.statut !== "Brouillon");

// Document en cours d'édition
let ed = null; // { type, id, data, editeur, modifie, paiements }
export const editionOuverte = () => ed !== null;
export const typeEdition = () => ed?.type;

// =============================================================
//  Listes
// =============================================================
export function initDocuments() {
  for (const type of Object.keys(CONFIG)) {
    ecouter(type, () => rendreListe(type));
    $(`recherche-${type}`).addEventListener("input", () => rendreListe(type));
    $(`filtre-${type}`).addEventListener("change", () => rendreListe(type));
    $(`nouveau-${type}`).hidden = !peutEcrire();
    $(`nouveau-${type}`).onclick = () => ouvrirEditeur(type, null);
    $(`liste-${type}`).addEventListener("click", (e) => actionListe(type, e));
  }
  ecouter("clients", () => Object.keys(CONFIG).forEach(rendreListe));
  ecouter("chantiers", () => rendreListe("devis"));
  // Champs de l'en-tête, des taxes et des paiements : un seul écouteur pour toutes les éditions
  $("vue-edition").addEventListener("input", (e) => {
    if (!ed || e.target.closest("#ed-lots")) return;
    if (e.target.dataset.p !== undefined) {
      const p = ed.paiements[Number(e.target.dataset.p)];
      const f = e.target.dataset.f;
      p[f] = f === "montant" ? lireNombre(e.target.value) : e.target.value;
    }
    ed.modifie = true; majTotaux();
  });
  $("vue-edition").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pact]");
    if (!b || !ed) return;
    if (b.dataset.pact === "ajout") {
      const reste = Math.max(0, calculTaxes(lireFormulaire()).ttc - ed.paiements.reduce((s, p) => s + (Number(p.montant) || 0), 0));
      ed.paiements.push({ date: aujourdhui(), mode: "Virement", reference: "", montant: reste });
    } else ed.paiements.splice(Number(b.dataset.p), 1);
    ed.modifie = true; rendrePaiements(); majTotaux();
  });
}

function montantAffiche(type, d) {
  if (type === "dqe") return fcfa(d.totalHT ?? totalLots(d.lots));
  if (type === "factures" && !["Brouillon", "Annulée"].includes(d.statut)) {
    const r = resteDe(d);
    return `${fcfa(ttcDe(d))}${r > 0 ? `<br><small class="${d.echeance && d.echeance < aujourdhui() ? "alerte" : ""}" style="font-weight:600">reste ${fcfa(r)}</small>` : ""}`;
  }
  return fcfa(ttcDe(d));
}

function rendreListe(type) {
  const cfg = CONFIG[type];
  const txt = $(`recherche-${type}`).value.trim().toLowerCase();
  const statut = $(`filtre-${type}`).value;
  const liste = etat[type].filter(d => {
    if (statut === "impayees") { if (!(resteDe(d) > 0 && !["Brouillon", "Annulée"].includes(d.statut))) return false; }
    else if (statut && (d.statut || "Brouillon") !== statut) return false;
    if (!txt) return true;
    return [d.numero, d.objet, d.clientNom, d.lieu, d.devisNumero].some(v => String(v || "").toLowerCase().includes(txt));
  });
  $(`nb-${type}`).textContent = `${liste.length} ${nomDoc(type)}(s) affiché(s) sur ${etat[type].length}`;
  $(`liste-${type}`).innerHTML = liste.length ? liste.map(d => {
    const chantier = type === "devis" && etat.chantiers.find(c => c.devisId === d.id);
    const sousLigne = d.dqeNumero ? `depuis ${echap(d.dqeNumero)}`
      : type === "factures" ? [d.typeFacture !== "Facture" ? d.typeFacture : "", d.devisNumero ? "devis " + d.devisNumero : ""].filter(Boolean).map(echap).join(" · ") : "";
    return `<tr>
      <td><strong>${echap(d.numero || "—")}</strong></td>
      <td>${echap(d.objet)}${sousLigne ? `<br><small style="color:var(--gris)">${sousLigne}</small>` : ""}</td>
      <td>${echap(d.clientNom)}</td>
      <td class="masque-mobile">${dateFr(d.date)}</td>
      <td style="text-align:right;white-space:nowrap">${montantAffiche(type, d)}</td>
      <td>${badgeStatut(d.statut)}</td>
      <td><div class="actions">
        <button class="btn secondaire petit" data-ouvrir="${d.id}">Ouvrir</button>
        <button class="btn secondaire petit" data-imprimer="${d.id}">Imprimer</button>
        ${type === "dqe" && peutEcrire() ? `<button class="btn petit" data-vers-devis="${d.id}">→ Devis</button>` : ""}
        ${type === "devis" && d.statut === "Accepté" && peutEcrire() ? `<button class="btn petit" data-vers-facture="${d.id}">→ Facture</button>
          ${chantier ? `<a class="btn secondaire petit" href="#chantiers" data-voir-chantier="${chantier.id}">Chantier</a>` : `<button class="btn secondaire petit" data-vers-chantier="${d.id}">→ Chantier</button>`}` : ""}
        ${estAdmin() ? `<button class="btn danger petit" data-supprimer="${d.id}">Supprimer</button>` : ""}
      </div></td>
    </tr>`;
  }).join("")
    : `<tr><td colspan="7" class="vide">${etat[type].length ? "Aucun résultat." : `Aucun(e) ${nomDoc(type)} pour l'instant.`}</td></tr>`;
}

async function actionListe(type, e) {
  const b = e.target.closest("button, a[data-voir-chantier]");
  if (!b) return;
  const trouver = (id) => etat[type].find(x => x.id === id);
  if (b.dataset.ouvrir) ouvrirEditeur(type, trouver(b.dataset.ouvrir));
  if (b.dataset.imprimer) imprimerDoc(type, trouver(b.dataset.imprimer));
  if (b.dataset.versDevis) creerDevisDepuisDqe(trouver(b.dataset.versDevis));
  if (b.dataset.versFacture) ouvrirCreationFacture(trouver(b.dataset.versFacture));
  if (b.dataset.versChantier) creerChantierDepuisDevis(trouver(b.dataset.versChantier));
  if (b.dataset.voirChantier) { e.preventDefault(); import("./chantiers.js").then(m => m.ouvrirFiche(b.dataset.voirChantier)); }
  if (b.dataset.supprimer) {
    const d = trouver(b.dataset.supprimer);
    if (type === "factures" && payeDe(d) > 0 && !confirm("Cette facture a des paiements enregistrés. Il vaut mieux la passer en « Annulée ». Supprimer quand même ?")) return;
    if (!confirm(`Supprimer définitivement ${nomDoc(type)} ${d.numero} ?`)) return;
    try { await deleteDoc(doc(db, CONFIG[type].collection, d.id)); toast("Supprimé."); }
    catch (ex) { toast("Suppression refusée : " + ex.message); }
  }
}

function imprimerDoc(type, d) {
  imprimer({ type, d, societe: etat.societe, client: etat.clients.find(c => c.id === d.clientId) });
}

// Ouvre un nouveau document pré-rempli (utilisé par Prospects et Chantiers)
export const nouveauDocument = (type, data) => ouvrirEditeur(type, data, true);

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
//  Création d'une facture à partir d'un devis accepté
// =============================================================
export function ouvrirCreationFacture(devis, chantierId = "") {
  if (!devis?.id) { toast("Enregistrez d'abord le devis."); return; }
  const ht = devis.totalHT ?? totalLots(devis.lots);
  const precedentes = etat.factures.filter(f => f.devisId === devis.id && f.statut !== "Annulée");
  const dejaHT = precedentes.reduce((s, f) => s + (f.totalHT ?? totalLots(f.lots)), 0);
  const nSituation = precedentes.filter(f => f.typeFacture === "Situation de travaux").length + 1;
  chantierId ||= etat.chantiers.find(c => c.devisId === devis.id)?.id || "";
  const avancement = etat.chantiers.find(c => c.id === chantierId)?.avancement;

  const { el, fermer } = fenetre(`
    <h2>Facturer le devis ${echap(devis.numero)}</h2>
    <table class="table-lignes" style="margin-bottom:14px">
      <tr><td>Montant du devis HT</td><td style="text-align:right"><strong>${fcfa(ht)}</strong></td></tr>
      <tr><td>Déjà facturé HT (${precedentes.length} facture(s)${precedentes.length ? " : " + precedentes.map(f => echap(f.numero)).join(", ") : ""})</td>
        <td style="text-align:right"><strong>${fcfa(dejaHT)}</strong></td></tr>
      <tr><td>Reste à facturer HT</td><td style="text-align:right"><strong>${fcfa(ht - dejaHT)}</strong></td></tr>
    </table>
    <div class="champ"><label>Type de facture</label>
      <label class="case"><input type="radio" name="tf" value="acompte" ${precedentes.length ? "" : "checked"}> Facture d'acompte (pourcentage du devis)</label>
      <label class="case"><input type="radio" name="tf" value="situation" ${precedentes.length ? "checked" : ""}> Situation de travaux n° ${nSituation} (avancement cumulé, factures précédentes déduites)</label>
      <label class="case"><input type="radio" name="tf" value="solde"> Facture de solde (100 %, factures précédentes déduites)</label>
      <label class="case"><input type="radio" name="tf" value="totale" ${precedentes.length ? "disabled" : ""}> Facture totale (reprend toutes les lignes du devis)</label>
    </div>
    <div class="champ" id="fc-pct-bloc"><label id="fc-pct-lib">Pourcentage</label>
      <input type="number" id="fc-pct" min="0" max="100" step="any" value="${precedentes.length ? (avancement || "") : 30}" style="max-width:140px"></div>
    <p class="aide" id="fc-apercu" style="margin:0 0 10px"></p>
    <div class="pied"><button class="btn secondaire" data-fermer>Annuler</button><button class="btn" id="fc-ok">Préparer la facture</button></div>`);

  const typeChoisi = () => el.querySelector('input[name="tf"]:checked').value;
  const maj = () => {
    const t = typeChoisi(), pct = lireNombre(el.querySelector("#fc-pct").value);
    el.querySelector("#fc-pct-bloc").hidden = t === "solde" || t === "totale";
    el.querySelector("#fc-pct-lib").textContent = t === "acompte" ? "Pourcentage d'acompte (%)" : "Avancement cumulé des travaux (%)";
    const montant = t === "acompte" ? ht * pct / 100 : t === "situation" ? ht * pct / 100 - dejaHT : t === "solde" ? ht - dejaHT : ht;
    el.querySelector("#fc-apercu").innerHTML = `Montant HT de cette facture : <strong>${fcfa(montant)}</strong> (taxes du devis en plus).`;
  };
  el.addEventListener("input", maj); el.addEventListener("change", maj); maj();

  el.querySelector("#fc-ok").onclick = () => {
    const t = typeChoisi(), pct = lireNombre(el.querySelector("#fc-pct").value);
    if ((t === "acompte" || t === "situation") && !(pct > 0 && pct <= 100)) { toast("Indiquez un pourcentage entre 1 et 100."); return; }
    const ref = `devis ${devis.numero}`;
    const deduction = dejaHT > 0 ? [{ designation: `À déduire : factures précédentes (${precedentes.map(f => f.numero).join(", ")})`, unite: "ff", quantite: 1, pu: -Math.round(dejaHT) }] : [];
    let lots, typeFacture;
    if (t === "totale") { lots = structuredClone(devis.lots || []); typeFacture = "Facture"; }
    else if (t === "acompte") {
      typeFacture = "Facture d'acompte";
      lots = [{ nom: "Acompte", lignes: [{ designation: `Acompte de ${pct} % sur le ${ref} (${fcfa(ht)} HT)`, unite: "ff", quantite: 1, pu: Math.round(ht * pct / 100) }] }];
    } else {
      const p = t === "solde" ? 100 : pct;
      typeFacture = t === "solde" ? "Facture de solde" : "Situation de travaux";
      lots = [{ nom: t === "solde" ? "Solde des travaux" : `Situation de travaux n° ${nSituation}`, lignes: [
        { designation: `Travaux exécutés à ${p} % du ${ref} (${fcfa(ht)} HT)`, unite: "ff", quantite: 1, pu: Math.round(ht * p / 100) },
        ...deduction] }];
    }
    fermer();
    ouvrirEditeur("factures", {
      objet: devis.objet, clientId: devis.clientId, clientNom: devis.clientNom, lieu: devis.lieu, lots, typeFacture,
      devisId: devis.id, devisNumero: devis.numero, chantierId,
      appliquerTVA: devis.appliquerTVA, appliquerAIB: devis.appliquerAIB, tauxTVA: devis.tauxTVA, tauxAIB: devis.tauxAIB
    }, true);
  };
}

// =============================================================
//  Éditeur (DQE, devis ou facture)
// =============================================================
function plusJours(date, n) {
  const d = new Date(date + "T12:00:00"); d.setDate(d.getDate() + (Number(n) || 0));
  return d.toISOString().slice(0, 10);
}

function valeursParDefaut(type) {
  const s = etat.societe;
  const base = { objet: "", clientId: "", clientNom: "", lieu: "", date: aujourdhui(), statut: "Brouillon", notes: "", lots: [] };
  if (type !== "dqe") Object.assign(base, {
    appliquerTVA: true, appliquerAIB: true, tauxTVA: s.tauxTVA, tauxAIB: s.tauxAIB
  });
  if (type === "devis") Object.assign(base, { validite: s.validiteJours, conditions: s.conditions });
  if (type === "factures") Object.assign(base, {
    typeFacture: "Facture", echeance: plusJours(aujourdhui(), 30), paiements: [], chantierId: "",
    conditions: s.conditionsFacture || "Paiement à 30 jours à compter de la date de facture.\nRèglement par virement, chèque ou Mobile Money."
  });
  return base;
}

function ouvrirEditeur(type, data, nouveauDepuisModele = false) {
  const cfg = CONFIG[type];
  const existant = data?.id && !nouveauDepuisModele;
  const d = { ...valeursParDefaut(type), ...(data || {}) };
  if (!existant) { delete d.id; if (nouveauDepuisModele) { delete d.numero; d.statut = "Brouillon"; } }
  const ro = !peutEcrire();
  const dis = ro ? "disabled" : "";
  const fac = type === "factures";

  const optionsClients = [`<option value="">— Choisir un client —</option>`]
    .concat(etat.clients.map(c => `<option value="${c.id}" ${c.id === d.clientId ? "selected" : ""}>${echap(c.nom)}${c.ville ? " — " + echap(c.ville) : ""}</option>`));
  if (d.clientId && !etat.clients.some(c => c.id === d.clientId))
    optionsClients.push(`<option value="${echap(d.clientId)}" selected>${echap(d.clientNom)} (supprimé)</option>`);
  const optionsChantiers = `<option value="">—</option>` + etat.chantiers.map(c =>
    `<option value="${c.id}" ${c.id === d.chantierId ? "selected" : ""}>${echap(c.nom)}</option>`).join("");
  const origine = d.dqeNumero ? ` — établi à partir du ${echap(d.dqeNumero)}` : d.devisNumero ? ` — établie à partir du devis ${echap(d.devisNumero)}` : "";

  $("vue-edition").innerHTML = `
    <div class="entete">
      <div>
        <h1>${existant ? cfg.nom + " " + echap(d.numero) : (fac ? "Nouvelle facture" : "Nouveau " + nomDoc(type))}</h1>
        <p class="sous-titre">${cfg.nomLong}${existant ? "" : " — le numéro sera attribué à l'enregistrement"}${origine}</p>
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
        <div class="champ"><label>Statut${fac ? " (le paiement le met à jour)" : ""}</label><select id="ed-statut" ${dis}>
          ${cfg.statuts.map(s => `<option ${s === d.statut ? "selected" : ""}>${s}</option>`).join("")}</select></div>
        ${type === "devis" ? `<div class="champ"><label>Validité (jours)</label><input id="ed-validite" type="number" min="1" value="${echap(d.validite)}" ${dis}></div>` : ""}
        ${fac ? `
          <div class="champ"><label>Type de facture</label><select id="ed-type-facture" ${dis}>
            ${TYPES_FACTURE.map(t => `<option ${t === d.typeFacture ? "selected" : ""}>${t}</option>`).join("")}</select></div>
          <div class="champ"><label>Échéance de paiement</label><input id="ed-echeance" type="date" value="${echap(d.echeance)}" ${dis}></div>
          <div class="champ"><label>Chantier</label><select id="ed-chantier" ${dis}>${optionsChantiers}</select></div>` : ""}
      </div>
    </div>

    ${type === "dqe" && !ro ? `<div class="barre-outils outils-dqe">
      <button class="btn" id="ed-import-cahier">📥 Importer un cahier des détails</button>
      <button class="btn secondaire" id="ed-ajout-ouvrages">🧮 Ajouter des ouvrages du sous-détail</button>
      <span class="aide" style="margin:auto 0">Prix calculés depuis le déboursé sec × K (menu « Sous-détails des prix »).</span>
    </div>` : ""}
    <div id="ed-lots"></div>
    ${fac ? "" : `<div id="ed-materiaux"></div>`}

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

    ${fac ? `<div class="panneau"><h2>Paiements reçus</h2><div id="ed-paiements"></div></div>` : ""}

    <div class="panneau">
      ${cfg.taxes ? `<div class="champ"><label>${fac ? "Conditions de paiement" : "Conditions"} (imprimées sur le document)</label>
        <textarea id="ed-conditions" rows="4" ${dis}>${echap(d.conditions)}</textarea></div>` : ""}
      <div class="champ"><label>Observations</label><textarea id="ed-notes" rows="2" ${dis}>${echap(d.notes)}</textarea></div>
    </div>`;

  ed = { type, id: existant ? d.id : null, data: d, modifie: !existant && !!data, editeur: null, paiements: structuredClone(d.paiements || []) };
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

  if (fac) rendrePaiements();
  majTotaux();
  naviguer("edition");
  window.scrollTo(0, 0);
}

function rendrePaiements() {
  const ro = !peutEcrire(), dis = ro ? "disabled" : "";
  $("ed-paiements").innerHTML = `
    <table class="table-lignes">
      <thead><tr><th style="width:160px">Date</th><th style="width:170px">Mode</th><th>Référence (n° de chèque, de virement…)</th>
        <th style="width:160px">Montant (FCFA)</th>${ro ? "" : `<th style="width:36px"></th>`}</tr></thead>
      <tbody>${ed.paiements.length ? ed.paiements.map((p, i) => `<tr>
        <td><input type="date" data-p="${i}" data-f="date" value="${echap(p.date)}" ${dis}></td>
        <td><select data-p="${i}" data-f="mode" ${dis}>${MODES_PAIEMENT.map(m => `<option ${m === p.mode ? "selected" : ""}>${m}</option>`).join("")}</select></td>
        <td><input data-p="${i}" data-f="reference" value="${echap(p.reference)}" ${dis}></td>
        <td><input type="number" step="any" min="0" data-p="${i}" data-f="montant" value="${p.montant || ""}" ${dis}></td>
        ${ro ? "" : `<td><button type="button" class="btn-x" data-pact="suppr" data-p="${i}" title="Supprimer">✕</button></td>`}
      </tr>`).join("") : `<tr><td colspan="5" class="vide" style="padding:14px">Aucun paiement enregistré.</td></tr>`}</tbody>
    </table>
    ${ro ? "" : `<button type="button" class="btn secondaire petit" data-pact="ajout" style="margin-top:10px">+ Enregistrer un paiement</button>`}`;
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
  if (ed.data.devisId) { d.devisId = ed.data.devisId; d.devisNumero = ed.data.devisNumero; }
  if (type !== "dqe") Object.assign(d, {
    appliquerTVA: $("ed-tva").checked,
    appliquerAIB: $("ed-aib").checked,
    tauxTVA: Number($("ed-taux-tva").value) || 0,
    tauxAIB: Number($("ed-taux-aib").value) || 0,
    conditions: $("ed-conditions").value.trim()
  });
  if (type === "devis") d.validite = Number($("ed-validite").value) || null;
  if (type === "factures") Object.assign(d, {
    typeFacture: $("ed-type-facture").value,
    echeance: $("ed-echeance").value,
    chantierId: $("ed-chantier").value,
    paiements: ed.paiements.filter(p => Number(p.montant) > 0).map(p => ({ ...p, montant: Number(p.montant) || 0 }))
  });
  return d;
}

function majTotaux() {
  if (!ed) return;
  const d = lireFormulaire();
  if (ed.type === "dqe" || ed.type === "devis") {
    clearTimeout(majTotaux._t);
    majTotaux._t = setTimeout(() => { if (ed && $("ed-materiaux")) rendreMateriaux($("ed-materiaux"), d.lots, d.objet || "DQE"); }, 250);
  }
  if (ed.type !== "dqe") {
    const t = calculTaxes(d);
    const paye = ed.type === "factures" ? payeDe(d) : 0;
    $("ed-totaux").innerHTML = `
      <tr><td>Total HT</td><td>${fcfa(t.ht)}</td></tr>
      ${d.appliquerTVA ? `<tr><td>TVA (${d.tauxTVA} %)</td><td>${fcfa(t.tva)}</td></tr>` : ""}
      ${d.appliquerAIB ? `<tr><td>AIB (${d.tauxAIB} %)</td><td>${fcfa(t.aib)}</td></tr>` : ""}
      <tr class="grand"><td>${d.appliquerTVA || d.appliquerAIB ? "Total TTC" : "Total net"}</td><td>${fcfa(t.ttc)}</td></tr>
      ${ed.type === "factures" ? `<tr><td>Déjà payé</td><td>${fcfa(paye)}</td></tr>
        <tr class="reste"><td>Reste à payer</td><td>${fcfa(Math.max(0, t.ttc - paye))}</td></tr>
        ${paye > t.ttc ? `<tr><td class="alerte">Trop-perçu</td><td class="alerte">${fcfa(paye - t.ttc)}</td></tr>` : ""}` : ""}`;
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
  if (!d.objet) { toast("Indiquez l'objet du document."); $("ed-objet").focus(); return false; }
  if (!d.clientId) { toast("Choisissez un client."); $("ed-client").focus(); return false; }
  if (!d.lots.some(l => l.lignes.length)) { toast("Ajoutez au moins une ligne."); return false; }

  if (cfg.taxes) { const t = calculTaxes(d); Object.assign(d, { totalHT: t.ht, montantTVA: t.tva, montantAIB: t.aib, totalTTC: t.ttc }); }
  else d.totalHT = totalLots(d.lots);

  // Facture : le statut suit les paiements (sauf brouillon et annulée)
  if (ed.type === "factures" && !["Brouillon", "Annulée"].includes(d.statut)) {
    const paye = payeDe(d);
    d.statut = paye >= d.totalTTC ? "Payée" : paye > 0 ? "Partiellement payée" : "Émise";
    d.montantPaye = paye;
    $("ed-statut").value = d.statut;
  }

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
      const st = document.querySelector("#vue-edition .sous-titre");
      st.textContent = st.textContent.replace(" — le numéro sera attribué à l'enregistrement", "");
    }
    ed.data = { ...ed.data, ...d, numero: d.numero || ed.data.numero, id: ed.id };
    ed.modifie = false;
    toast(`${cfg.nom} ${ed.data.numero} enregistré(e).`);
    if (ed.type === "devis" && d.statut === "Accepté") marquerProspectGagne(d.clientId);
    return true;
  } catch (ex) {
    toast(ex.code === "permission-denied" ? "Action non autorisée (vérifiez les règles Firestore)." : "Erreur : " + ex.message);
    return false;
  } finally {
    btn.disabled = false; btn.textContent = "Enregistrer";
  }
}

// Devis accepté → le prospect d'origine passe à « Gagné »
async function marquerProspectGagne(clientId) {
  const p = etat.prospects.find(x => x.clientId === clientId && x.etape !== "Gagné");
  if (!p) return;
  try { await updateDoc(doc(db, "prospects", p.id), { etape: "Gagné", modifieLe: serverTimestamp(), modifiePar: etat.profil.email }); }
  catch { /* sans importance */ }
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
