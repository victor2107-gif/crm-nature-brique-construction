// =============================================================
//  CRM NBC — Éditeur de lots et de lignes (utilisé par DQE et Devis)
// =============================================================
import { echap, nombre, fcfa, montantLigne, sousTotalLot } from "./commun.js";

const UNITES = ["u", "m", "ml", "m²", "m³", "kg", "t", "ff", "ens", "j", "h"];
const LOTS_COURANTS = [
  "Installation de chantier", "Terrassement", "Fondations", "Gros œuvre – Béton armé", "Gros œuvre – Maçonnerie",
  "Élévation en briques de terre cuite", "Charpente – Couverture", "Menuiserie bois",
  "Menuiserie métallique / aluminium", "Électricité", "Plomberie – Sanitaire",
  "Revêtements de sols et murs", "Enduits – Peinture", "Faux plafond", "VRD – Aménagements extérieurs"
];

const ORDRE_LOTS = ["installation de chantier", "terrassement", "fondations", "gros œuvre – béton armé", "gros œuvre – maçonnerie",
  "élévation en briques de terre cuite", "charpente – couverture", "menuiserie bois", "menuiserie métallique / aluminium",
  "électricité", "plomberie – sanitaire", "revêtements de sols et murs", "enduits – peinture", "faux plafond", "vrd – aménagements extérieurs"];
const ligneVide = () => ({ designation: "", unite: "u", quantite: 0, pu: 0 });
const lireNombre = (v) => Number(String(v).replace(/\s/g, "").replace(",", ".")) || 0;

export function creerEditeurLots(el, lotsInit, { lectureSeule = false, onChange = () => {} } = {}) {
  let lots = structuredClone(lotsInit && lotsInit.length
    ? lotsInit
    : [{ nom: "Installation de chantier", lignes: [ligneVide()] }]);
  const ro = lectureSeule ? "disabled" : "";

  function rendre() {
    el.innerHTML = `
      <datalist id="liste-lots">${LOTS_COURANTS.map(n => `<option value="${echap(n)}">`).join("")}</datalist>
      ${lots.map((lot, l) => `
      <div class="panneau lot">
        <div class="lot-tete">
          <span class="lot-num">Lot ${l + 1}</span>
          <input class="lot-nom" list="liste-lots" data-l="${l}" data-f="nom" value="${echap(lot.nom)}" placeholder="Nom du lot (ex. Fondations)" ${ro}>
          ${lectureSeule ? "" : `<button type="button" class="btn danger petit" data-act="suppr-lot" data-l="${l}">Supprimer le lot</button>`}
        </div>
        <div style="overflow-x:auto">
          <table class="table-lignes">
            <thead><tr>
              <th style="width:64px">N°</th><th>Désignation</th><th style="width:86px">Unité</th>
              <th style="width:100px">Quantité</th><th style="width:130px">P.U. (FCFA)</th>
              <th style="width:140px;text-align:right">Montant</th>
              ${lectureSeule ? "" : `<th style="width:36px"></th>`}
            </tr></thead>
            <tbody>
              ${lot.lignes.map((li, i) => `
              <tr>
                <td class="num">${l + 1}.${i + 1}${li.ouvrageId ? ` <span title="Ligne liée au sous-détail des prix${li.acierRatio != null ? ` — acier réel ${Math.round(li.acierRatio)} kg/${echap(li.unite)}` : ""}">🧮</span>` : ""}</td>
                <td><input data-l="${l}" data-i="${i}" data-f="designation" value="${echap(li.designation)}" placeholder="Description de l'ouvrage" ${ro}></td>
                <td><select data-l="${l}" data-i="${i}" data-f="unite" ${ro}>
                  ${[...new Set([...UNITES, li.unite || "u"])].map(u => `<option ${u === li.unite ? "selected" : ""}>${echap(u)}</option>`).join("")}
                </select></td>
                <td><input type="number" step="any" min="0" data-l="${l}" data-i="${i}" data-f="quantite" value="${li.quantite || ""}" ${ro}></td>
                <td><input type="number" step="any" min="0" data-l="${l}" data-i="${i}" data-f="pu" value="${li.pu || ""}" ${ro}></td>
                <td class="montant" data-m="${l}-${i}">${nombre(montantLigne(li))}</td>
                ${lectureSeule ? "" : `<td><button type="button" class="btn-x" title="Supprimer la ligne" data-act="suppr-ligne" data-l="${l}" data-i="${i}">✕</button></td>`}
              </tr>`).join("")}
            </tbody>
          </table>
        </div>
        <div class="lot-pied">
          ${lectureSeule ? "<span></span>" : `<button type="button" class="btn secondaire petit" data-act="ajout-ligne" data-l="${l}">+ Ajouter une ligne</button>`}
          <div>Sous-total lot ${l + 1} : <strong data-st="${l}">${fcfa(sousTotalLot(lot))}</strong></div>
        </div>
      </div>`).join("")}
      ${lectureSeule ? "" : `<button type="button" class="btn secondaire" data-act="ajout-lot">+ Ajouter un lot</button>`}`;
  }

  el.addEventListener("input", (e) => {
    const t = e.target, f = t.dataset.f;
    if (!f) return;
    const l = Number(t.dataset.l);
    if (t.dataset.i === undefined) {
      lots[l][f] = t.value;
    } else {
      const i = Number(t.dataset.i);
      const li = lots[l].lignes[i];
      li[f] = (f === "quantite" || f === "pu") ? lireNombre(t.value) : t.value;
      const m = el.querySelector(`[data-m="${l}-${i}"]`);
      if (m) m.textContent = nombre(montantLigne(li));
    }
    const st = el.querySelector(`[data-st="${l}"]`);
    if (st) st.textContent = fcfa(sousTotalLot(lots[l]));
    onChange();
  });

  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const l = Number(b.dataset.l);
    switch (b.dataset.act) {
      case "ajout-lot": lots.push({ nom: "", lignes: [ligneVide()] }); break;
      case "suppr-lot":
        if (!confirm(`Supprimer le lot ${l + 1} et toutes ses lignes ?`)) return;
        lots.splice(l, 1); break;
      case "ajout-ligne": lots[l].lignes.push(ligneVide()); break;
      case "suppr-ligne": lots[l].lignes.splice(Number(b.dataset.i), 1); break;
      default: return;
    }
    rendre();
    onChange();
  });

  rendre();

  // Ajoute des lignes dans les lots portant le nom voulu (créés au besoin)
  // liste : [{ lot: "Fondations", ligne: { designation, unite, quantite, pu, ouvrageId, ... } }]
  function ajouterLignes(liste) {
    const estVide = (li) => !li.designation.trim() && !li.quantite && !li.pu;
    for (const lot of lots) lot.lignes = lot.lignes.filter(li => !estVide(li));
    lots = lots.filter(lot => lot.lignes.length);   // retire les lots restés vides (ex. lot par défaut)
    for (const { lot: nom, ligne } of liste) {
      let lot = lots.find(x => x.nom.trim().toLowerCase() === String(nom).trim().toLowerCase());
      if (!lot) { lot = { nom, lignes: [] }; lots.push(lot); }
      lot.lignes.push({ ...ligneVide(), ...ligne });
    }
    // Remet les lots dans l'ordre habituel d'un DQE (les lots inconnus restent à la fin)
    const rang = (lot) => { const i = ORDRE_LOTS.indexOf(lot.nom.trim().toLowerCase()); return i < 0 ? 999 : i; };
    lots = lots.map((lot, i) => ({ lot, i })).sort((a, b) => rang(a.lot) - rang(b.lot) || a.i - b.i).map(x => x.lot);
    rendre();
    onChange();
  }

  return {
    ajouterLignes,
    // Renvoie les lots sans les lignes entièrement vides
    getLots: () => structuredClone(lots).map(lot => ({
      nom: lot.nom.trim(),
      lignes: lot.lignes.filter(li => li.designation.trim() || li.quantite || li.pu)
    }))
  };
}
