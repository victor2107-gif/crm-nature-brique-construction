// =============================================================
//  CRM NBC — Module Chantiers
//  Chantier ouvert depuis un devis accepté : avancement, journal, achats et dépenses,
//  matériaux prévus (sous-détail) / achetés, facturation et marge.
// =============================================================
import { db } from "./firebase-config.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import {
  etat, ecouter, $, echap, fcfa, nombre, dateFr, aujourdhui, toast, naviguer, fenetre, lireNombre,
  peutEcrire, estAdmin, badgeStatut, totalLots
} from "./commun.js";
import { besoinsDesLots } from "./calculs-chantier.js";
import { ouvrirCreationFacture, nouveauDocument, ttcDe, payeDe } from "./documents.js";

export const STATUTS_CHANTIER = ["En préparation", "En cours", "Suspendu", "Terminé", "Réceptionné"];
const CATEGORIES = ["Matériaux", "Main-d'œuvre", "Matériel / location", "Transport", "Divers"];

let ficheId = null;
export const ficheOuverte = () => ficheId !== null;

const montantDepenses = (ch) => (ch.depenses || []).reduce((s, x) => s + (Number(x.montant) || 0), 0);
const facturesDu = (ch) => etat.factures.filter(f => f.statut !== "Annulée" && f.statut !== "Brouillon" &&
  (f.chantierId === ch.id || (ch.devisId && f.devisId === ch.devisId)));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// =============================================================
//  Liste
// =============================================================
export function initChantiers() {
  ecouter("chantiers", () => { rendreListe(); if (ficheId) rendreFiche(); });
  ecouter("factures", () => { rendreListe(); if (ficheId) rendreFiche(); });
  ecouter("biblio", () => { if (ficheId) rendreFiche(); });
  $("nouveau-chantiers").hidden = !peutEcrire();
  $("nouveau-chantiers").onclick = () => ouvrirInfos(null);
  $("recherche-chantiers").addEventListener("input", rendreListe);
  $("filtre-chantiers").addEventListener("change", rendreListe);
  $("liste-chantiers").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const ch = etat.chantiers.find(x => x.id === (b.dataset.ouvrir || b.dataset.supprimer));
    if (b.dataset.ouvrir) ouvrirFiche(ch.id);
    if (b.dataset.supprimer) {
      if (!confirm(`Supprimer définitivement le chantier « ${ch.nom} » avec son journal et ses dépenses ?`)) return;
      try { await deleteDoc(doc(db, "chantiers", ch.id)); toast("Chantier supprimé."); }
      catch (ex) { toast("Suppression refusée : " + ex.message); }
    }
  });
  $("vue-fiche-chantier").addEventListener("click", actionFiche);
}

function rendreListe() {
  const txt = $("recherche-chantiers").value.trim().toLowerCase();
  const statut = $("filtre-chantiers").value;
  const tous = etat.chantiers;
  const liste = tous.filter(c => {
    if (statut === "actifs" ? ["Terminé", "Réceptionné"].includes(c.statut) : statut && c.statut !== statut) return false;
    return !txt || [c.nom, c.clientNom, c.lieu, c.devisNumero, c.chef].some(v => String(v || "").toLowerCase().includes(txt));
  });
  $("nb-chantiers").textContent = `${liste.length} chantier(s) affiché(s) sur ${tous.length}`;
  $("liste-chantiers").innerHTML = liste.length ? liste.map(c => {
    const dep = montantDepenses(c), fact = facturesDu(c).reduce((s, f) => s + (f.totalHT ?? 0), 0);
    const retard = c.dateFin && c.dateFin < aujourdhui() && !["Terminé", "Réceptionné"].includes(c.statut);
    return `<tr>
      <td><strong>${echap(c.nom)}</strong>${c.devisNumero ? `<br><small style="color:var(--gris)">devis ${echap(c.devisNumero)}</small>` : ""}</td>
      <td>${echap(c.clientNom)}<br><small style="color:var(--gris)">${echap(c.lieu)}</small></td>
      <td style="min-width:130px"><div class="barre"><span style="width:${Number(c.avancement) || 0}%"></span></div><small>${Number(c.avancement) || 0} %</small></td>
      <td class="masque-mobile ${retard ? "alerte" : ""}">${dateFr(c.dateDebut)} → ${dateFr(c.dateFin)}${retard ? " ⏰" : ""}</td>
      <td style="text-align:right;white-space:nowrap" class="masque-mobile">${fcfa(c.montantHT)}<br>
        <small style="color:var(--gris)">dépensé ${nombre(dep)} · facturé ${nombre(fact)}</small></td>
      <td>${badgeStatut(c.statut)}</td>
      <td><div class="actions"><button class="btn secondaire petit" data-ouvrir="${c.id}">Ouvrir</button>
        ${estAdmin() ? `<button class="btn danger petit" data-supprimer="${c.id}">Supprimer</button>` : ""}</div></td>
    </tr>`;
  }).join("") : `<tr><td colspan="7" class="vide">${tous.length ? "Aucun chantier ne correspond." : "Aucun chantier. Ouvrez-en un depuis un devis accepté (« → Chantier ») ou avec « + Nouveau chantier »."}</td></tr>`;
}

// =============================================================
//  Création / informations générales
// =============================================================
export function creerChantierDepuisDevis(devis) {
  const deja = etat.chantiers.find(c => c.devisId === devis.id);
  if (deja) { ouvrirFiche(deja.id); return; }
  ouvrirInfos(null, devis);
}

function ouvrirInfos(ch, devis = null) {
  const ro = !peutEcrire(), dis = ro ? "disabled" : "";
  const d = ch || {
    nom: devis?.objet || "", devisId: devis?.id || "", lieu: devis?.lieu || "", statut: "En préparation",
    dateDebut: aujourdhui(), dateFin: "", chef: "", avancement: 0, notes: ""
  };
  const devisAcceptes = etat.devis.filter(v => v.statut === "Accepté" && (!etat.chantiers.some(c => c.devisId === v.id) || v.id === d.devisId));
  const { el, fermer } = fenetre(`
    <h2>${ch ? "Informations du chantier" : "Nouveau chantier"}</h2>
    <form id="form-chantier">
      <div class="champ"><label>Devis accepté (reprend le client, le montant et les quantités prévues)</label>
        <select name="devisId" ${dis} ${ch?.devisId ? "disabled" : ""}><option value="">— Sans devis —</option>
        ${devisAcceptes.map(v => `<option value="${v.id}" ${v.id === d.devisId ? "selected" : ""}>${echap(v.numero)} — ${echap(v.clientNom)} — ${echap(v.objet)}</option>`).join("")}</select></div>
      <div class="champ" id="ch-client-bloc"><label>Client (si pas de devis)</label>
        <select name="clientId" ${dis}><option value="">—</option>${etat.clients.map(c => `<option value="${c.id}" ${c.id === d.clientId ? "selected" : ""}>${echap(c.nom)}</option>`).join("")}</select></div>
      <div class="champ"><label>Nom du chantier *</label><input name="nom" value="${echap(d.nom)}" ${dis}></div>
      <div class="grille2">
        <div class="champ"><label>Lieu</label><input name="lieu" value="${echap(d.lieu)}" ${dis}></div>
        <div class="champ"><label>Chef de chantier</label><input name="chef" value="${echap(d.chef)}" ${dis}></div>
        <div class="champ"><label>Date de démarrage</label><input type="date" name="dateDebut" value="${echap(d.dateDebut)}" ${dis}></div>
        <div class="champ"><label>Date de fin prévue</label><input type="date" name="dateFin" value="${echap(d.dateFin)}" ${dis}></div>
        <div class="champ"><label>Statut</label><select name="statut" ${dis}>${STATUTS_CHANTIER.map(s => `<option ${s === d.statut ? "selected" : ""}>${s}</option>`).join("")}</select></div>
        <div class="champ"><label>Montant du marché HT (FCFA)</label><input type="number" min="0" step="any" name="montantHT" value="${d.montantHT || ""}" placeholder="repris du devis" ${dis}></div>
      </div>
      <div class="champ"><label>Notes</label><textarea name="notes" rows="2" ${dis}>${echap(d.notes)}</textarea></div>
      <div class="erreur" id="ch-erreur"></div>
      <div class="pied"><button type="button" class="btn secondaire" data-fermer>Annuler</button>${ro ? "" : `<button class="btn" type="submit">Enregistrer</button>`}</div>
    </form>`);

  const form = el.querySelector("#form-chantier");
  const majDevis = () => {
    const v = etat.devis.find(x => x.id === form.elements.devisId.value);
    el.querySelector("#ch-client-bloc").hidden = !!v;
    if (v && !ch) {
      if (!form.elements.nom.value) form.elements.nom.value = v.objet || "";
      if (!form.elements.lieu.value) form.elements.lieu.value = v.lieu || "";
      form.elements.montantHT.value = v.totalHT ?? totalLots(v.lots);
    }
  };
  form.elements.devisId.addEventListener("change", majDevis); majDevis();

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = form.elements;
    const v = etat.devis.find(x => x.id === (ch?.devisId || f.devisId.value));
    const client = v ? { clientId: v.clientId, clientNom: v.clientNom } : (() => {
      const c = etat.clients.find(x => x.id === f.clientId.value); return { clientId: c?.id || "", clientNom: c?.nom || "" };
    })();
    const data = {
      nom: f.nom.value.trim(), lieu: f.lieu.value.trim(), chef: f.chef.value.trim(), dateDebut: f.dateDebut.value,
      dateFin: f.dateFin.value, statut: f.statut.value, notes: f.notes.value.trim(), montantHT: lireNombre(f.montantHT.value), ...client
    };
    if (!data.nom) { el.querySelector("#ch-erreur").textContent = "Indiquez le nom du chantier."; return; }
    if (!data.clientId) { el.querySelector("#ch-erreur").textContent = "Choisissez un devis ou un client."; return; }
    try {
      if (ch) {
        await updateDoc(doc(db, "chantiers", ch.id), { ...data, modifieLe: serverTimestamp(), modifiePar: etat.profil.email });
        toast("Chantier modifié.");
      } else {
        if (v) Object.assign(data, { devisId: v.id, devisNumero: v.numero, dqeId: v.dqeId || "", lots: structuredClone(v.lots || []) });
        const ref = await addDoc(collection(db, "chantiers"), {
          ...data, avancement: 0, depenses: [],
          journal: [{ date: aujourdhui(), texte: "Ouverture du chantier" + (v ? ` (devis ${v.numero})` : ""), par: etat.profil.nom || etat.profil.email }],
          creeLe: serverTimestamp(), creePar: etat.profil.email
        });
        toast("Chantier créé.");
        fermer();
        ouvrirFiche(ref.id);
        return;
      }
      fermer();
    } catch (ex) {
      el.querySelector("#ch-erreur").textContent = ex.code === "permission-denied" ? "Action non autorisée (règles Firestore)." : ex.message;
    }
  });
}

// =============================================================
//  Fiche chantier
// =============================================================
export function ouvrirFiche(id) {
  ficheId = id;
  rendreFiche();
  naviguer("fiche-chantier");
  window.scrollTo(0, 0);
}
export function fermerFiche() { ficheId = null; $("vue-fiche-chantier").innerHTML = ""; }

function rendreFiche() {
  const ch = etat.chantiers.find(c => c.id === ficheId);
  if (!ch) { $("vue-fiche-chantier").innerHTML = `<p class="vide">Chantier introuvable.</p>`; return; }
  const ro = !peutEcrire(), dis = ro ? "disabled" : "";
  const b = etat.biblio;
  const prevu = b && ch.lots ? besoinsDesLots(ch.lots, b) : { lignes: [], ds: 0, lignesLiees: 0 };
  const depenses = (ch.depenses || []).slice().sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const totalDep = montantDepenses(ch);
  const fact = facturesDu(ch);
  const factHT = fact.reduce((s, f) => s + (f.totalHT ?? 0), 0);
  const factTTC = fact.reduce((s, f) => s + ttcDe(f), 0);
  const encaisse = fact.reduce((s, f) => s + payeDe(f), 0);
  const montant = Number(ch.montantHT) || 0;
  const avancement = Number(ch.avancement) || 0;
  const devis = etat.devis.find(v => v.id === ch.devisId);

  // Matériaux : prévu (sous-détail) / acheté (dépenses liées à un matériau)
  const achete = {};
  for (const x of ch.depenses || []) if (x.ressourceId) achete[x.ressourceId] = (achete[x.ressourceId] || 0) + (Number(x.quantite) || 0);
  const materiaux = prevu.lignes.filter(l => l.categorie === "Matériau" && l.id !== "eau");
  const fmtQ = (q, l) => l.id === "ciment" ? `${nombre(Math.ceil(q / (l.sac || 50)))} sacs` : `${q.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${echap(l.unite)}`;
  const qAchat = (l) => l.id === "ciment" ? (achete.ciment || 0) : (achete[l.id] || 0);   // ciment acheté saisi en kg

  const parCat = CATEGORIES.map(c => [c, (ch.depenses || []).filter(x => (x.categorie || "Divers") === c).reduce((s, x) => s + (Number(x.montant) || 0), 0)]).filter(x => x[1] > 0);

  $("vue-fiche-chantier").innerHTML = `
    <div class="entete">
      <div><h1>${echap(ch.nom)} ${badgeStatut(ch.statut)}</h1>
        <p class="sous-titre">${echap(ch.clientNom)}${ch.lieu ? " — " + echap(ch.lieu) : ""}${ch.devisNumero ? ` — devis ${echap(ch.devisNumero)}` : ""}${ch.chef ? ` — chef de chantier : ${echap(ch.chef)}` : ""}
          <br>Du ${dateFr(ch.dateDebut)} au ${dateFr(ch.dateFin)}${ch.dateFin && ch.dateFin < aujourdhui() && !["Terminé", "Réceptionné"].includes(ch.statut) ? ` <span class="alerte">— date de fin dépassée</span>` : ""}</p></div>
      <div class="boutons">
        <button class="btn secondaire" data-act="retour">← Retour</button>
        <button class="btn secondaire" data-act="infos">${ro ? "Informations" : "Modifier les informations"}</button>
        ${!ro ? `<button class="btn" data-act="facturer">Facturer</button>` : ""}
      </div>
    </div>

    <div class="tuiles">
      <div class="tuile"><div class="libelle">Montant du marché HT</div><div class="valeur petit">${fcfa(montant)}</div>
        <div class="note">${prevu.lignesLiees ? `déboursé sec prévu ${fcfa(prevu.ds)}` : "pas de lignes liées au sous-détail"}</div></div>
      <div class="tuile"><div class="libelle">Dépenses à ce jour</div><div class="valeur petit">${fcfa(totalDep)}</div>
        <div class="note">${prevu.ds ? `${Math.round(totalDep / prevu.ds * 100)} % du déboursé sec prévu` : "&nbsp;"}</div></div>
      <div class="tuile"><div class="libelle">Facturé HT / encaissé</div><div class="valeur petit">${fcfa(factHT)}</div>
        <div class="note">${montant ? Math.round(factHT / montant * 100) + " % du marché" : ""} · encaissé ${fcfa(encaisse)} sur ${fcfa(factTTC)} TTC</div></div>
      <div class="tuile"><div class="libelle">Résultat à ce jour</div><div class="valeur petit ${factHT - totalDep < 0 ? "alerte" : ""}">${fcfa(factHT - totalDep)}</div>
        <div class="note">facturé HT − dépenses · prévu en fin : ${fcfa(montant - prevu.ds)}</div></div>
    </div>

    <div class="panneau">
      <h2>Avancement</h2>
      <div class="avancement">
        <input type="range" min="0" max="100" step="5" value="${avancement}" id="fc-avancement" ${dis}>
        <strong id="fc-avancement-val">${avancement} %</strong>
        <select id="fc-statut" ${dis}>${STATUTS_CHANTIER.map(s => `<option ${s === ch.statut ? "selected" : ""}>${s}</option>`).join("")}</select>
        ${ro ? "" : `<button class="btn petit" data-act="avancement">Enregistrer</button>`}
      </div>
      ${montant ? `<p class="aide" style="margin:8px 0 0">Travaux exécutés ≈ ${fcfa(montant * avancement / 100)} HT · facturé ${fcfa(factHT)} HT${montant * avancement / 100 - factHT > 1 ? ` → <strong>${fcfa(montant * avancement / 100 - factHT)} HT restent à facturer</strong>` : ""}.</p>` : ""}
    </div>

    <div class="panneau">
      <h2>Matériaux : prévu / acheté</h2>
      ${materiaux.length ? `<table class="table-lignes">
        <thead><tr><th>Matériau</th><th style="text-align:right">Prévu</th><th style="text-align:right">Acheté</th><th style="text-align:right">Reste à acheter</th><th style="width:170px"></th></tr></thead>
        <tbody>${materiaux.map(l => {
          const a = qAchat(l), pc = l.quantite ? Math.min(100, Math.round(a / l.quantite * 100)) : 0, reste = l.quantite - a;
          return `<tr><td>${echap(l.nom)}</td><td style="text-align:right">${fmtQ(l.quantite, l)}</td><td style="text-align:right">${fmtQ(a, l)}</td>
            <td style="text-align:right" class="${reste < 0 ? "alerte" : ""}">${reste < 0 ? "dépassé de " + fmtQ(-reste, l) : fmtQ(reste, l)}</td>
            <td><div class="barre ${a > l.quantite * 1.05 ? "rouge" : ""}"><span style="width:${pc}%"></span></div></td></tr>`;
        }).join("")}</tbody></table>
        <p class="aide" style="margin:8px 0 0">Prévu : calculé depuis les lignes du devis liées au sous-détail des prix. Acheté : dépenses « Matériaux » rattachées à un matériau (ciment en kg).</p>`
        : `<p class="aide" style="margin:0">Aucune quantité prévue : le devis de ce chantier n'a pas de lignes créées depuis le sous-détail des prix ou un cahier des détails.</p>`}
    </div>

    <div class="panneau">
      <div class="lot-tete" style="justify-content:space-between"><h2 style="margin:0">Achats et dépenses (${fcfa(totalDep)})</h2>
        ${ro ? "" : `<button class="btn petit" data-act="depense">+ Ajouter une dépense</button>`}</div>
      ${parCat.length ? `<p class="aide" style="margin:6px 0 10px">${parCat.map(([c, m]) => `${echap(c)} : <strong>${nombre(m)}</strong>`).join(" · ")}</p>` : ""}
      <div style="overflow-x:auto"><table class="table-lignes">
        <thead><tr><th style="width:100px">Date</th><th>Désignation</th><th>Catégorie</th><th style="text-align:right">Quantité</th>
          <th>Fournisseur / bénéficiaire</th><th style="text-align:right">Montant</th>${ro ? "" : `<th style="width:36px"></th>`}</tr></thead>
        <tbody>${depenses.length ? depenses.map(x => `<tr>
          <td>${dateFr(x.date)}</td><td>${echap(x.designation)}</td><td>${echap(x.categorie)}</td>
          <td style="text-align:right">${x.quantite ? `${Number(x.quantite).toLocaleString("fr-FR")} ${echap(x.unite || "")}` : "—"}</td>
          <td>${echap(x.fournisseur) || "—"}</td><td style="text-align:right;font-weight:600">${nombre(x.montant)}</td>
          ${ro ? "" : `<td><button class="btn-x" data-act="suppr-depense" data-id="${x.id}" title="Supprimer">✕</button></td>`}</tr>`).join("")
          : `<tr><td colspan="7" class="vide" style="padding:14px">Aucune dépense enregistrée.</td></tr>`}</tbody>
      </table></div>
    </div>

    <div class="grille2" style="align-items:start">
      <div class="panneau">
        <h2>Journal de chantier</h2>
        ${ro ? "" : `<div class="ajout-suivi" style="margin-bottom:10px"><input id="fc-journal" placeholder="Ex. Coulage des semelles terminé, 2 maçons absents"><button class="btn secondaire petit" data-act="journal">Ajouter</button></div>`}
        <div class="historique">${(ch.journal || []).slice().reverse().map(j => `<div class="suivi"><span>${dateFr(j.date)}</span>${echap(j.texte)}${j.par ? ` <small>— ${echap(j.par)}</small>` : ""}</div>`).join("") || `<div class="aide" style="margin:0">Rien de noté.</div>`}</div>
      </div>
      <div class="panneau">
        <h2>Factures du chantier</h2>
        ${fact.length ? `<table class="table-lignes"><tbody>${fact.map(f => `<tr><td><strong>${echap(f.numero)}</strong><br><small style="color:var(--gris)">${echap(f.typeFacture || "")} · ${dateFr(f.date)}</small></td>
          <td style="text-align:right">${fcfa(ttcDe(f))}<br><small>payé ${nombre(payeDe(f))}</small></td><td>${badgeStatut(f.statut)}</td></tr>`).join("")}</tbody></table>`
          : `<p class="aide" style="margin:0">Aucune facture émise pour ce chantier.</p>`}
        ${devis ? "" : (ro ? "" : `<p class="aide" style="margin:8px 0 0">Ce chantier n'a pas de devis : « Facturer » ouvre une facture libre.</p>`)}
      </div>
    </div>`;

  const r = $("fc-avancement");
  if (r) r.oninput = () => { $("fc-avancement-val").textContent = r.value + " %"; };
  const j = $("fc-journal");
  if (j) j.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); $("vue-fiche-chantier").querySelector('[data-act="journal"]').click(); } };
}

async function majChantier(ch, data, message) {
  try {
    await updateDoc(doc(db, "chantiers", ch.id), { ...data, modifieLe: serverTimestamp(), modifiePar: etat.profil.email });
    if (message) toast(message);
    return true;
  } catch (ex) {
    toast(ex.code === "permission-denied" ? "Action non autorisée (règles Firestore)." : "Erreur : " + ex.message);
    return false;
  }
}

async function actionFiche(e) {
  const b = e.target.closest("[data-act]");
  if (!b) return;
  const ch = etat.chantiers.find(c => c.id === ficheId);
  if (!ch) return;
  const qui = etat.profil.nom || etat.profil.email;
  switch (b.dataset.act) {
    case "retour": fermerFiche(); naviguer("chantiers"); break;
    case "infos": ouvrirInfos(ch); break;
    case "facturer": {
      const devis = etat.devis.find(v => v.id === ch.devisId);
      if (devis) ouvrirCreationFacture(devis, ch.id);
      else nouveauDocument("factures", { objet: ch.nom, clientId: ch.clientId, clientNom: ch.clientNom, lieu: ch.lieu, chantierId: ch.id });
      break;
    }
    case "avancement": {
      const av = Number($("fc-avancement").value), st = $("fc-statut").value;
      const journal = [...(ch.journal || [])];
      if (av !== Number(ch.avancement || 0) || st !== ch.statut)
        journal.push({ date: aujourdhui(), texte: `Avancement ${av} %${st !== ch.statut ? ` — statut « ${st} »` : ""}`, par: qui });
      await majChantier(ch, { avancement: av, statut: st, journal }, "Avancement enregistré.");
      break;
    }
    case "journal": {
      const t = $("fc-journal").value.trim();
      if (!t) return;
      await majChantier(ch, { journal: [...(ch.journal || []), { date: aujourdhui(), texte: t, par: qui }] });
      break;
    }
    case "depense": ouvrirDepense(ch); break;
    case "suppr-depense": {
      const x = (ch.depenses || []).find(d => d.id === b.dataset.id);
      if (!x || !confirm(`Supprimer la dépense « ${x.designation} » (${fcfa(x.montant)}) ?`)) return;
      await majChantier(ch, { depenses: ch.depenses.filter(d => d.id !== x.id) }, "Dépense supprimée.");
      break;
    }
  }
}

function ouvrirDepense(ch) {
  const ressources = (etat.biblio?.ressources || []).filter(r => r.categorie === "Matériau" && r.id !== "eau");
  const { el, fermer } = fenetre(`
    <h2>Nouvelle dépense — ${echap(ch.nom)}</h2>
    <form id="form-depense">
      <div class="grille2">
        <div class="champ"><label>Date</label><input type="date" name="date" value="${aujourdhui()}"></div>
        <div class="champ"><label>Catégorie</label><select name="categorie">${CATEGORIES.map(c => `<option>${c}</option>`).join("")}</select></div>
      </div>
      <div class="champ" id="dp-mat"><label>Matériau du sous-détail (pour le suivi prévu / acheté)</label>
        <select name="ressourceId"><option value="">— Autre achat —</option>${ressources.map(r => `<option value="${r.id}">${echap(r.nom)} (${echap(r.unite)})</option>`).join("")}</select></div>
      <div class="champ"><label>Désignation *</label><input name="designation" placeholder="Ex. Ciment CPJ 42.5 — 40 sacs"></div>
      <div class="grille3">
        <div class="champ"><label>Quantité</label><input type="number" step="any" min="0" name="quantite"></div>
        <div class="champ"><label>Unité</label><input name="unite"></div>
        <div class="champ"><label>Montant payé (FCFA) *</label><input type="number" step="any" min="0" name="montant"></div>
      </div>
      <p class="aide" id="dp-aide" style="margin:-6px 0 10px"></p>
      <div class="champ"><label>Fournisseur / bénéficiaire</label><input name="fournisseur"></div>
      <div class="erreur" id="dp-erreur"></div>
      <div class="pied"><button type="button" class="btn secondaire" data-fermer>Annuler</button><button class="btn" type="submit">Enregistrer</button></div>
    </form>`);
  const f = el.querySelector("#form-depense").elements;
  const maj = () => {
    el.querySelector("#dp-mat").hidden = f.categorie.value !== "Matériaux";
    if (f.categorie.value !== "Matériaux") f.ressourceId.value = "";
    const r = ressources.find(x => x.id === f.ressourceId.value);
    el.querySelector("#dp-aide").textContent = r
      ? (r.id === "ciment" ? "Ciment : saisir la quantité en kg (1 sac = 50 kg). " : "") + `Prix du sous-détail : ${nombre(r.pu)} FCFA / ${r.unite}.`
      : "";
  };
  f.categorie.addEventListener("change", maj);
  f.ressourceId.addEventListener("change", () => {
    const r = ressources.find(x => x.id === f.ressourceId.value);
    if (r) { f.unite.value = r.unite; if (!f.designation.value) f.designation.value = r.nom; }
    maj();
  });
  f.quantite.addEventListener("input", () => {
    const r = ressources.find(x => x.id === f.ressourceId.value);
    if (r && !f.montant.dataset.touche) f.montant.value = Math.round(lireNombre(f.quantite.value) * r.pu) || "";
  });
  f.montant.addEventListener("input", () => { f.montant.dataset.touche = "1"; });
  maj();

  el.querySelector("#form-depense").addEventListener("submit", async (e) => {
    e.preventDefault();
    const x = {
      id: uid(), date: f.date.value || aujourdhui(), categorie: f.categorie.value, ressourceId: f.ressourceId.value,
      designation: f.designation.value.trim(), quantite: lireNombre(f.quantite.value), unite: f.unite.value.trim(),
      montant: lireNombre(f.montant.value), fournisseur: f.fournisseur.value.trim(), par: etat.profil.email
    };
    if (!x.designation || !x.montant) { el.querySelector("#dp-erreur").textContent = "La désignation et le montant sont obligatoires."; return; }
    if (await majChantier(ch, { depenses: [...(ch.depenses || []), x] }, "Dépense enregistrée.")) fermer();
  });
}
