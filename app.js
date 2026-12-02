// =============================================================
//  CRM NBC — Démarrage, navigation et tableau de bord
// =============================================================
import { db, deconnexion, protegerPage } from "./firebase-config.js";
import {
  collection, onSnapshot, query, orderBy, doc, getDoc
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { etat, publier, ecouter, $, echap, fcfa, dateFr, toast, SOCIETE_DEFAUT, badgeStatut, calculTaxes, aujourdhui } from "./commun.js";
import { initClients } from "./clients.js";
import { initDocuments, editionOuverte, quitterEdition, typeEdition, resteDe } from "./documents.js";
import { initProspects, relancesDues } from "./prospects.js";
import { initChantiers, ficheOuverte, fermerFiche, ouvrirFiche } from "./chantiers.js";
import { initParametres } from "./parametres.js";
import { chargerBibliotheque, initSousDetails, sousDetailsModifies } from "./sous-details.js";

const VUES = ["tableau", "clients", "prospects", "dqe", "devis", "factures", "chantiers", "fiche-chantier", "sousdetails", "parametres", "edition"];
const ROLES = { admin: "Administrateur", commercial: "Commercial", lecture: "Lecture seule" };

protegerPage(async (p) => {
  etat.profil = p;
  $("qui").textContent = p.nom || p.email;
  $("role").textContent = ROLES[p.role] || p.role;
  const prenom = (p.nom || "").split(" ").filter(m => m && m !== m.toUpperCase()).pop() || p.nom || "";
  $("bonjour").textContent = `Bonjour ${prenom}, voici l'activité du CRM.`;

  try {
    const s = await getDoc(doc(db, "parametres", "societe"));
    etat.societe = { ...SOCIETE_DEFAUT, ...(s.exists() ? s.data() : {}) };
  } catch {
    etat.societe = { ...SOCIETE_DEFAUT };
  }

  await chargerBibliotheque();
  initSousDetails();
  initClients();
  initDocuments();
  initProspects();
  initChantiers();
  initParametres();
  initTableau();
  for (const nom of ["clients", "prospects", "dqe", "devis", "factures", "chantiers"]) ecouterCollection(nom);

  $("app").style.visibility = "visible";
  afficherVue(location.hash.slice(1));
});

$("btn-deco").onclick = async () => {
  if (editionOuverte() && !quitterEdition()) return;
  await deconnexion();
  location.href = "login.html";
};

function ecouterCollection(nom) {
  const q = query(collection(db, nom), orderBy("creeLe", "desc"));
  onSnapshot(q, (snap) => {
    etat[nom] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    publier(nom);
  }, (e) => {
    console.error(nom, e);
    toast(e.code === "permission-denied"
      ? `Accès refusé à « ${nom} » : publiez les nouvelles règles Firestore.`
      : `Erreur de lecture (${nom}) : ${e.message}`);
  });
}

// ---------- Navigation ----------
function afficherVue(vue) {
  if (!VUES.includes(vue)) vue = "tableau";
  if (vue === "edition" && !editionOuverte()) vue = "devis";
  if (vue === "fiche-chantier" && !ficheOuverte()) vue = "chantiers";
  if (vue !== "fiche-chantier" && ficheOuverte()) fermerFiche();
  for (const v of VUES) $(`vue-${v}`).hidden = v !== vue;
  const actif = vue === "edition" ? typeEdition() : vue === "fiche-chantier" ? "chantiers" : vue;
  document.querySelectorAll(".menu a[data-vue]").forEach(a => a.classList.toggle("actif", a.dataset.vue === actif));
}
window.addEventListener("hashchange", () => afficherVue(location.hash.slice(1)));

// Quitter un document non enregistré depuis le menu : demander confirmation
document.querySelectorAll(".menu a[data-vue]").forEach(a => a.addEventListener("click", (e) => {
  if (editionOuverte() && !quitterEdition()) { e.preventDefault(); return; }
  if (location.hash === "#sousdetails" && a.dataset.vue !== "sousdetails" && sousDetailsModifies()
      && !confirm("Les sous-détails modifiés ne sont pas enregistrés. Quitter quand même ?")) e.preventDefault();
}));

// ---------- Tableau de bord ----------
function initTableau() {
  const maj = () => {
    const devis = etat.devis;
    const enAttente = devis.filter(d => d.statut === "Envoyé");
    const acceptes = devis.filter(d => d.statut === "Accepté");
    const ttc = (d) => d.totalTTC ?? calculTaxes(d).ttc;

    $("t-clients").textContent = etat.clients.length;
    $("t-dqe").textContent = etat.dqe.length;
    $("t-attente").textContent = enAttente.length;
    $("t-attente-montant").textContent = fcfa(enAttente.reduce((s, d) => s + ttc(d), 0));
    $("t-acceptes").textContent = fcfa(acceptes.reduce((s, d) => s + ttc(d), 0));
    $("t-acceptes-nb").textContent = `${acceptes.length} devis accepté(s)`;

    $("derniers-devis").innerHTML = devis.length ? devis.slice(0, 6).map(d => `
      <tr><td><strong>${echap(d.numero)}</strong></td><td>${echap(d.clientNom)}</td>
      <td class="masque-mobile">${dateFr(d.date)}</td>
      <td style="text-align:right;white-space:nowrap">${fcfa(ttc(d))}</td><td>${badgeStatut(d.statut)}</td></tr>`).join("")
      : `<tr><td colspan="5" class="vide">Aucun devis pour l'instant.</td></tr>`;

    $("derniers").innerHTML = etat.clients.length ? etat.clients.slice(0, 6).map(c => `
      <tr><td><strong>${echap(c.nom)}</strong></td>
      <td class="masque-mobile">${echap(c.ville) || "—"}</td>
      <td>${echap(c.telephone)}</td>
      <td class="masque-mobile">${dateFr(c.creeLe)}</td></tr>`).join("")
      : `<tr><td colspan="4" class="vide">Aucun client pour l'instant.</td></tr>`;
  };
  const majSuivi = () => {
    const enCours = etat.prospects.filter(p => !["Gagné", "Perdu"].includes(p.etape));
    const rel = relancesDues();
    $("t-prospects").textContent = enCours.length;
    $("t-relances").textContent = rel.length ? `⏰ ${rel.length} relance(s) à faire` : "aucune relance en retard";
    $("pastille-relances").hidden = !rel.length;
    $("pastille-relances").textContent = rel.length;
    $("bloc-relances").hidden = !rel.length;
    $("liste-relances").innerHTML = rel.slice(0, 8).map(p => `<tr>
      <td><strong>${echap(p.nom)}</strong><br><small style="color:var(--gris)">${echap(p.projet || "")}</small></td>
      <td>${echap(p.telephone)}</td><td>${badgeStatut(p.etape)}</td>
      <td class="alerte">${dateFr(p.relance)}</td></tr>`).join("");

    const actifs = etat.chantiers.filter(c => !["Terminé", "Réceptionné"].includes(c.statut));
    const retard = actifs.filter(c => c.dateFin && c.dateFin < aujourdhui()).length;
    $("t-chantiers").textContent = actifs.length;
    $("t-chantiers-note").textContent = retard ? `⏰ ${retard} en retard` : `${etat.chantiers.length} au total`;

    const ouvertes = etat.factures.filter(f => !["Brouillon", "Annulée"].includes(f.statut) && resteDe(f) > 0);
    const echues = ouvertes.filter(f => f.echeance && f.echeance < aujourdhui());
    $("t-reste").textContent = fcfa(ouvertes.reduce((s, f) => s + resteDe(f), 0));
    $("t-reste-note").textContent = `${ouvertes.length} facture(s)` + (echues.length ? ` · ⏰ ${echues.length} échue(s) : ${fcfa(echues.reduce((s, f) => s + resteDe(f), 0))}` : "");
  };
  ecouter("clients", maj);
  ecouter("dqe", maj);
  ecouter("devis", maj);
  for (const c of ["prospects", "chantiers", "factures"]) ecouter(c, majSuivi);
}
