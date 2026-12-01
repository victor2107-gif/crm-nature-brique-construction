// =============================================================
//  CRM NBC — Module Clients
// =============================================================
import { db } from "./firebase-config.js";
import {
  collection, addDoc, updateDoc, deleteDoc, doc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";
import { etat, ecouter, $, echap, toast, peutEcrire, estAdmin } from "./commun.js";

let enEdition = null;

export function initClients() {
  ecouter("clients", rendreClients);
  $("recherche").addEventListener("input", rendreClients);
  $("filtre-type").addEventListener("change", rendreClients);
  document.querySelectorAll('[data-action="nouveau-client"]').forEach(b => {
    b.hidden = !peutEcrire();
    b.onclick = () => ouvrirFenetre();
  });
  $("btn-annuler").onclick = fermerFenetre;
  $("voile-client").addEventListener("click", e => { if (e.target.id === "voile-client") fermerFenetre(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") fermerFenetre(); });
  $("form-client").addEventListener("submit", enregistrer);
  $("liste-clients").addEventListener("click", actionLigne);
}

function rendreClients() {
  const clients = etat.clients;
  const txt = $("recherche").value.trim().toLowerCase();
  const type = $("filtre-type").value;
  const liste = clients.filter(c => {
    if (type && c.type !== type) return false;
    if (!txt) return true;
    return [c.nom, c.contact, c.telephone, c.telephone2, c.email, c.ville]
      .some(v => String(v || "").toLowerCase().includes(txt));
  });
  $("nb-clients").textContent = `${liste.length} client(s) affiché(s) sur ${clients.length}`;
  $("liste-clients").innerHTML = liste.length ? liste.map(c => `
    <tr>
      <td><strong>${echap(c.nom)}</strong>${c.contact ? `<br><small style="color:var(--gris)">${echap(c.contact)}</small>` : ""}</td>
      <td><span class="badge ${c.type === "Particulier" ? "vert" : ""}">${echap(c.type)}</span></td>
      <td>${echap(c.telephone)}</td>
      <td class="masque-mobile">${echap(c.email) || "—"}</td>
      <td class="masque-mobile">${echap(c.ville) || "—"}</td>
      <td><div class="actions">
        <button class="btn secondaire petit" data-modifier="${c.id}">${peutEcrire() ? "Modifier" : "Voir"}</button>
        ${estAdmin() ? `<button class="btn danger petit" data-supprimer="${c.id}">Supprimer</button>` : ""}
      </div></td>
    </tr>`).join("")
    : `<tr><td colspan="6" class="vide">${clients.length ? "Aucun client ne correspond à la recherche." : "Aucun client pour l'instant. Cliquez sur « + Nouveau client »."}</td></tr>`;
}

function ouvrirFenetre(client = null) {
  const form = $("form-client");
  enEdition = client?.id || null;
  form.reset();
  $("erreur-client").textContent = "";
  $("titre-fenetre").textContent = client ? (peutEcrire() ? "Modifier le client" : "Fiche client") : "Nouveau client";
  if (client) for (const el of form.elements) if (el.name && client[el.name] != null) el.value = client[el.name];
  for (const el of form.elements) if (el.name) el.disabled = !peutEcrire();
  $("btn-enregistrer").hidden = !peutEcrire();
  $("voile-client").classList.add("ouvert");
  form.elements.nom.focus();
}
const fermerFenetre = () => $("voile-client").classList.remove("ouvert");

async function enregistrer(e) {
  e.preventDefault();
  const form = $("form-client");
  const data = Object.fromEntries(new FormData(form).entries());
  for (const k in data) data[k] = data[k].trim();
  if (!data.nom || !data.telephone) { $("erreur-client").textContent = "Le nom et le téléphone sont obligatoires."; return; }
  $("btn-enregistrer").disabled = true;
  try {
    if (enEdition) {
      await updateDoc(doc(db, "clients", enEdition), { ...data, modifieLe: serverTimestamp(), modifiePar: etat.profil.email });
      toast("Client modifié.");
    } else {
      await addDoc(collection(db, "clients"), { ...data, creeLe: serverTimestamp(), creePar: etat.profil.email });
      toast("Client ajouté.");
    }
    fermerFenetre();
  } catch (ex) {
    $("erreur-client").textContent = ex.code === "permission-denied"
      ? "Vous n'avez pas le droit d'effectuer cette action." : ex.message;
  } finally {
    $("btn-enregistrer").disabled = false;
  }
}

async function actionLigne(e) {
  const idMod = e.target.dataset.modifier;
  const idSup = e.target.dataset.supprimer;
  if (idMod) ouvrirFenetre(etat.clients.find(c => c.id === idMod));
  if (idSup) {
    const c = etat.clients.find(x => x.id === idSup);
    const lies = etat.devis.filter(d => d.clientId === idSup).length + etat.dqe.filter(d => d.clientId === idSup).length;
    const msg = lies
      ? `Ce client a ${lies} DQE/devis associé(s). Supprimer quand même « ${c?.nom} » ?`
      : `Supprimer définitivement le client « ${c?.nom} » ?`;
    if (!confirm(msg)) return;
    try { await deleteDoc(doc(db, "clients", idSup)); toast("Client supprimé."); }
    catch (ex) { toast("Suppression refusée : " + ex.message); }
  }
}
