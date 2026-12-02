// =============================================================
//  CRM NBC — Module Prospects (contacts avant devis : étapes, relances, conversion en client)
// =============================================================
import { db } from "./firebase-config.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import {
  etat, ecouter, $, echap, fcfa, dateFr, aujourdhui, toast, peutEcrire, estAdmin,
  badgeStatut, fenetre, lireNombre, estEchu
} from "./commun.js";
import { nouveauDocument } from "./documents.js";

export const ETAPES = ["Nouveau", "Contacté", "Rendez-vous / visite", "Devis en cours", "Gagné", "Perdu"];
const ETAPES_ACTIVES = ETAPES.slice(0, 4);
const TYPES = ["Particulier", "Entreprise", "Institution / ONG", "Administration"];
const SOURCES = ["Recommandation", "Nature Brique", "Facebook / Instagram", "Site web", "Salon / événement", "Appel d'offres", "Autre"];

let filtreEtape = "";

export const relancesDues = () => etat.prospects.filter(p => ETAPES_ACTIVES.includes(p.etape) && estEchu(p.relance));

export function initProspects() {
  ecouter("prospects", rendre);
  $("nouveau-prospect").hidden = !peutEcrire();
  $("nouveau-prospect").onclick = () => ouvrir(null);
  $("recherche-prospects").addEventListener("input", rendre);
  $("relances-prospects").addEventListener("change", rendre);
  $("pipeline").addEventListener("click", (e) => {
    const t = e.target.closest("[data-etape]");
    if (!t) return;
    filtreEtape = filtreEtape === t.dataset.etape ? "" : t.dataset.etape;
    rendre();
  });
  $("liste-prospects").addEventListener("click", action);
}

function rendre() {
  const tous = etat.prospects;
  const txt = $("recherche-prospects").value.trim().toLowerCase();
  const seulRelances = $("relances-prospects").checked;

  $("pipeline").innerHTML = ETAPES.map(e => {
    const liste = tous.filter(p => (p.etape || "Nouveau") === e);
    const budget = liste.reduce((s, p) => s + (Number(p.budget) || 0), 0);
    return `<button class="etape ${filtreEtape === e ? "actif" : ""}" data-etape="${echap(e)}">
      <span class="lib">${echap(e)}</span><span class="nb">${liste.length}</span>
      <span class="note">${budget ? fcfa(budget) : "&nbsp;"}</span></button>`;
  }).join("");

  const liste = tous.filter(p => {
    if (filtreEtape && (p.etape || "Nouveau") !== filtreEtape) return false;
    if (seulRelances && !(ETAPES_ACTIVES.includes(p.etape) && estEchu(p.relance))) return false;
    if (!txt) return true;
    return [p.nom, p.contact, p.telephone, p.ville, p.projet].some(v => String(v || "").toLowerCase().includes(txt));
  });
  const nbRel = relancesDues().length;
  $("nb-prospects").textContent = `${liste.length} prospect(s) affiché(s) sur ${tous.length}` +
    (nbRel ? ` — ${nbRel} relance(s) à faire` : "") + (filtreEtape ? ` — étape « ${filtreEtape} » (cliquer à nouveau pour tout voir)` : "");

  $("liste-prospects").innerHTML = liste.length ? liste.map(p => {
    const actif = ETAPES_ACTIVES.includes(p.etape || "Nouveau");
    const echu = actif && estEchu(p.relance);
    return `<tr>
      <td><strong>${echap(p.nom)}</strong>${p.contact ? `<br><small style="color:var(--gris)">${echap(p.contact)}</small>` : ""}</td>
      <td class="masque-mobile">${echap(p.projet) || "—"}${p.budget ? `<br><small style="color:var(--gris)">Budget ≈ ${fcfa(p.budget)}</small>` : ""}</td>
      <td>${echap(p.telephone)}</td>
      <td>${badgeStatut(p.etape || "Nouveau")}</td>
      <td class="${echu ? "alerte" : ""}">${actif && p.relance ? (echu ? "⏰ " : "") + dateFr(p.relance) : "—"}</td>
      <td><div class="actions">
        <button class="btn secondaire petit" data-ouvrir="${p.id}">${peutEcrire() ? "Ouvrir" : "Voir"}</button>
        ${peutEcrire() && !p.clientId && p.etape !== "Perdu" ? `<button class="btn petit" data-convertir="${p.id}">→ Client</button>` : ""}
        ${p.clientId ? `<span class="badge vert" title="Converti en client">client</span>` : ""}
        ${estAdmin() ? `<button class="btn danger petit" data-supprimer="${p.id}">Supprimer</button>` : ""}
      </div></td></tr>`;
  }).join("")
    : `<tr><td colspan="6" class="vide">${tous.length ? "Aucun prospect ne correspond." : "Aucun prospect pour l'instant. Cliquez sur « + Nouveau prospect »."}</td></tr>`;
}

async function action(e) {
  const b = e.target.closest("button");
  if (!b) return;
  const p = etat.prospects.find(x => x.id === (b.dataset.ouvrir || b.dataset.convertir || b.dataset.supprimer));
  if (!p) return;
  if (b.dataset.ouvrir) ouvrir(p);
  if (b.dataset.convertir) convertir(p);
  if (b.dataset.supprimer) {
    if (!confirm(`Supprimer définitivement le prospect « ${p.nom} » ?`)) return;
    try { await deleteDoc(doc(db, "prospects", p.id)); toast("Prospect supprimé."); }
    catch (ex) { toast("Suppression refusée : " + ex.message); }
  }
}

// ---------- Fiche prospect ----------
function ouvrir(p) {
  const d = { type: "Particulier", etape: "Nouveau", relance: "", historique: [], ...(p || {}) };
  const ro = !peutEcrire(), dis = ro ? "disabled" : "";
  const opt = (liste, sel) => liste.map(x => `<option ${x === sel ? "selected" : ""}>${echap(x)}</option>`).join("");
  let historique = structuredClone(d.historique || []);

  const { el, fermer } = fenetre(`
    <h2>${p ? (ro ? "Fiche prospect" : "Prospect : " + echap(p.nom)) : "Nouveau prospect"}</h2>
    <form id="form-prospect">
      <div class="grille2">
        <div class="champ"><label>Nom / Raison sociale *</label><input name="nom" value="${echap(d.nom)}" ${dis}></div>
        <div class="champ"><label>Type</label><select name="type" ${dis}>${opt(TYPES, d.type)}</select></div>
        <div class="champ"><label>Personne à contacter</label><input name="contact" value="${echap(d.contact)}" ${dis}></div>
        <div class="champ"><label>Téléphone *</label><input name="telephone" type="tel" value="${echap(d.telephone)}" placeholder="+229 01 …" ${dis}></div>
        <div class="champ"><label>E-mail</label><input name="email" type="email" value="${echap(d.email)}" ${dis}></div>
        <div class="champ"><label>Ville / Commune</label><input name="ville" value="${echap(d.ville)}" ${dis}></div>
        <div class="champ"><label>Source du contact</label><select name="source" ${dis}><option value="">—</option>${opt(SOURCES, d.source)}</select></div>
        <div class="champ"><label>Budget estimé (FCFA)</label><input name="budget" type="number" min="0" step="any" value="${d.budget || ""}" ${dis}></div>
      </div>
      <div class="champ"><label>Projet</label><input name="projet" value="${echap(d.projet)}" placeholder="Ex. Villa R+1 de 4 chambres à Abomey-Calavi" ${dis}></div>
      <div class="grille2">
        <div class="champ"><label>Étape</label><select name="etape" ${dis}>${opt(ETAPES, d.etape)}</select></div>
        <div class="champ"><label>Prochaine relance</label><input name="relance" type="date" value="${echap(d.relance)}" ${dis}></div>
      </div>
      <div class="champ"><label>Suivi des échanges</label>
        <div id="pr-historique" class="historique"></div>
        ${ro ? "" : `<div class="ajout-suivi"><input id="pr-note" placeholder="Ex. Appel : souhaite une visite du chantier modèle samedi"><button type="button" class="btn secondaire petit" id="pr-ajout">Ajouter</button></div>`}
      </div>
      <div class="champ"><label>Notes</label><textarea name="notes" rows="2" ${dis}>${echap(d.notes)}</textarea></div>
      <div class="erreur" id="pr-erreur"></div>
      <div class="pied"><button type="button" class="btn secondaire" data-fermer>${ro ? "Fermer" : "Annuler"}</button>
        ${ro ? "" : `<button type="submit" class="btn">Enregistrer</button>`}</div>
    </form>`);

  const rendreHisto = () => {
    el.querySelector("#pr-historique").innerHTML = historique.length
      ? historique.slice().reverse().map(h => `<div class="suivi"><span>${dateFr(h.date)}</span>${echap(h.texte)}${h.par ? ` <small>— ${echap(h.par)}</small>` : ""}</div>`).join("")
      : `<div class="aide" style="margin:0">Aucun échange noté.</div>`;
  };
  rendreHisto();
  const ajouterNote = () => {
    const inp = el.querySelector("#pr-note");
    if (!inp.value.trim()) return;
    historique.push({ date: aujourdhui(), texte: inp.value.trim(), par: etat.profil.nom || etat.profil.email });
    inp.value = ""; rendreHisto();
  };
  el.querySelector("#pr-ajout")?.addEventListener("click", ajouterNote);
  el.querySelector("#pr-note")?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ajouterNote(); } });

  el.querySelector("#form-prospect").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (el.querySelector("#pr-note")?.value.trim()) ajouterNote();
    const data = Object.fromEntries(new FormData(e.target).entries());
    for (const k in data) data[k] = String(data[k]).trim();
    data.budget = lireNombre(data.budget);
    data.historique = historique;
    if (!data.nom || !data.telephone) { el.querySelector("#pr-erreur").textContent = "Le nom et le téléphone sont obligatoires."; return; }
    try {
      if (p) await updateDoc(doc(db, "prospects", p.id), { ...data, modifieLe: serverTimestamp(), modifiePar: etat.profil.email });
      else await addDoc(collection(db, "prospects"), { ...data, creeLe: serverTimestamp(), creePar: etat.profil.email });
      toast(p ? "Prospect modifié." : "Prospect ajouté.");
      fermer();
    } catch (ex) {
      el.querySelector("#pr-erreur").textContent = ex.code === "permission-denied" ? "Action non autorisée (règles Firestore)." : ex.message;
    }
  });
}

// ---------- Conversion en client ----------
async function convertir(p) {
  const doublon = etat.clients.find(c => c.telephone && c.telephone.replace(/\s/g, "") === String(p.telephone || "").replace(/\s/g, ""));
  if (doublon && !confirm(`Un client a déjà ce numéro de téléphone : « ${doublon.nom} ». Créer quand même un nouveau client ?`)) return;
  if (!doublon && !confirm(`Créer le client « ${p.nom} » à partir de ce prospect ?`)) return;
  try {
    const client = {
      type: p.type || "Particulier", nom: p.nom, contact: p.contact || "", telephone: p.telephone || "",
      email: p.email || "", ville: p.ville || "", source: p.source || "", notes: [p.projet, p.notes].filter(Boolean).join("\n"),
      prospectId: p.id, creeLe: serverTimestamp(), creePar: etat.profil.email
    };
    const ref = await addDoc(collection(db, "clients"), client);
    await updateDoc(doc(db, "prospects", p.id), {
      clientId: ref.id, etape: p.etape === "Gagné" ? "Gagné" : "Devis en cours",
      historique: [...(p.historique || []), { date: aujourdhui(), texte: "Converti en client", par: etat.profil.nom || etat.profil.email }],
      modifieLe: serverTimestamp(), modifiePar: etat.profil.email
    });
    if (confirm(`Client « ${p.nom} » créé. Ouvrir un nouveau DQE pour ce client ?`)) {
      nouveauDocument("dqe", { clientId: ref.id, clientNom: p.nom, objet: p.projet || "", lieu: p.ville || "" });
    } else toast("Client créé.");
  } catch (ex) {
    toast(ex.code === "permission-denied" ? "Action non autorisée (règles Firestore)." : "Erreur : " + ex.message);
  }
}
