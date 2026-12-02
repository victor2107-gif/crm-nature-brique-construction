// =============================================================
//  CRM NBC — Outils communs (état partagé, formats, calculs)
// =============================================================
import { db } from "./firebase-config.js";
import { doc, runTransaction } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// ---------- État partagé entre les modules ----------
export const etat = { profil: null, societe: {}, clients: [], dqe: [], devis: [], prospects: [], chantiers: [], factures: [], biblio: null };
const abonnes = {};
export function ecouter(cle, fn) { (abonnes[cle] ||= []).push(fn); }
export function publier(cle) { (abonnes[cle] || []).forEach(fn => fn(etat[cle])); }

// ---------- Paramètres société par défaut (modifiables dans Paramètres) ----------
export const SOCIETE_DEFAUT = {
  raisonSociale: "Nature Brique Construction",
  slogan: "Maisons écologiques bio-sourcées",
  adresse: "Lot 364, Fidjrossè-Houéta, Cotonou, Littoral, Bénin",
  telephone: "+229 01 96 50 50 57",
  email: "infos@naturebrique.com",
  rccm: "",
  ifu: "",
  banque: "",
  tauxTVA: 18,
  tauxAIB: 1,
  validiteJours: 30,
  conditions: "Validité de l'offre : selon la durée indiquée ci-dessus.\nModalités de paiement : à préciser.\nDélai d'exécution : à préciser à la signature."
};

// ---------- Raccourcis ----------
export const $ = (id) => document.getElementById(id);
export const echap = (s) => String(s ?? "").replace(/[&<>"']/g, c =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const peutEcrire = () => ["admin", "commercial"].includes(etat.profil?.role);
export const estAdmin = () => etat.profil?.role === "admin";
export const naviguer = (vue) => {
  if (location.hash === "#" + vue) window.dispatchEvent(new HashChangeEvent("hashchange"));
  else location.hash = "#" + vue;
};

// ---------- Formats ----------
export const nombre = (n) => Math.round(Number(n) || 0).toLocaleString("fr-FR").replace(/[  ]/g, " ");
export const fcfa = (n) => nombre(n) + " FCFA";
export const aujourdhui = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export function dateFr(v) {
  if (!v) return "—";
  if (v.toDate) return v.toDate().toLocaleDateString("fr-FR");
  const m = String(v).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
}

// Fenêtre modale créée à la volée. Rend { el, fermer }.
export function fenetre(html, largeur = 640) {
  const voile = document.createElement("div");
  voile.className = "voile ouvert";
  voile.innerHTML = `<div class="fenetre" style="max-width:${largeur}px">${html}</div>`;
  document.body.appendChild(voile);
  const fermer = () => voile.remove();
  voile.addEventListener("mousedown", (e) => { if (e.target === voile) fermer(); });
  voile.addEventListener("click", (e) => { if (e.target.closest("[data-fermer]")) fermer(); });
  return { el: voile.firstElementChild, fermer };
}
export const lireNombre = (v) => Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")) || 0;
export const estEchu = (date) => !!date && date <= aujourdhui();

export function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.classList.add("visible");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("visible"), 2800);
}

// ---------- Numérotation automatique : NBC-DV-2026-001 ----------
export async function prochainNumero(prefixe) {
  const annee = new Date().getFullYear();
  const ref = doc(db, "compteurs", `${prefixe}-${annee}`);
  const n = await runTransaction(db, async (tx) => {
    const s = await tx.get(ref);
    const v = (s.exists() ? s.data().valeur : 0) + 1;
    tx.set(ref, { valeur: v });
    return v;
  });
  return `NBC-${prefixe}-${annee}-${String(n).padStart(3, "0")}`;
}

// ---------- Calculs ----------
export const montantLigne = (li) => (Number(li.quantite) || 0) * (Number(li.pu) || 0);
export const sousTotalLot = (lot) => (lot.lignes || []).reduce((s, li) => s + montantLigne(li), 0);
export const totalLots = (lots) => Math.round((lots || []).reduce((s, lot) => s + sousTotalLot(lot), 0));

// Taxes calculées sur le HT : total TTC = HT + TVA + AIB
export function calculTaxes(d) {
  const ht = totalLots(d.lots);
  const tva = d.appliquerTVA ? Math.round(ht * (Number(d.tauxTVA) || 0) / 100) : 0;
  const aib = d.appliquerAIB ? Math.round(ht * (Number(d.tauxAIB) || 0) / 100) : 0;
  return { ht, tva, aib, ttc: ht + tva + aib };
}

// ---------- Montant en lettres (français) ----------
const U = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix",
  "onze", "douze", "treize", "quatorze", "quinze", "seize", "dix-sept", "dix-huit", "dix-neuf"];
const D = ["", "dix", "vingt", "trente", "quarante", "cinquante", "soixante", "soixante", "quatre-vingt", "quatre-vingt"];
function sous100(n) {
  if (n < 20) return U[n];
  const d = Math.floor(n / 10), u = n % 10;
  if (d === 7 || d === 9) return D[d] + (d === 7 && u === 1 ? " et " : "-") + U[10 + u];
  if (u === 0) return D[d] + (d === 8 ? "s" : "");
  if (u === 1 && d !== 8) return D[d] + " et un";
  return D[d] + "-" + U[u];
}
function sous1000(n) {
  const c = Math.floor(n / 100), r = n % 100;
  let s = "";
  if (c > 0) { s = c === 1 ? "cent" : U[c] + " cent"; if (r === 0 && c > 1) s += "s"; }
  if (r > 0) s += (s ? " " : "") + sous100(r);
  return s;
}
export function enLettres(n) {
  n = Math.round(Math.abs(Number(n) || 0));
  if (n === 0) return "zéro";
  const parts = [];
  for (const [v, nom] of [[1e9, "milliard"], [1e6, "million"], [1e3, "mille"]]) {
    const q = Math.floor(n / v);
    if (q > 0) {
      if (nom === "mille") parts.push(q === 1 ? "mille" : sous1000(q).replace(/(cent|vingt)s$/, "$1") + " mille");
      else parts.push(sous1000(q) + " " + nom + (q > 1 ? "s" : ""));
      n %= v;
    }
  }
  if (n > 0) parts.push(sous1000(n));
  return parts.join(" ");
}

// ---------- Badges de statut ----------
const COULEURS = {
  "Brouillon": "gris", "Envoyé": "bleu", "Accepté": "vert", "Validé": "vert", "Refusé": "rouge",
  "Nouveau": "bleu", "Contacté": "", "Rendez-vous / visite": "", "Devis en cours": "bleu", "Gagné": "vert", "Perdu": "gris",
  "En préparation": "gris", "En cours": "bleu", "Suspendu": "rouge", "Terminé": "vert", "Réceptionné": "vert",
  "Émise": "bleu", "Partiellement payée": "", "Payée": "vert", "Annulée": "gris"
};
export const badgeStatut = (s) => `<span class="badge ${COULEURS[s] || ""}">${echap(s || "Brouillon")}</span>`;
