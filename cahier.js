// =============================================================
//  CRM NBC — Dans l'éditeur de DQE : import d'un cahier des détails,
//  ajout d'ouvrages de la bibliothèque, total des matériaux du chantier.
// =============================================================
import { etat, echap, nombre, fcfa, toast } from "./commun.js";
import { TYPES_CAHIER, puOuvrage, besoinsDesLots } from "./calculs-chantier.js";
import { analyserCahierPdf, analyserTableau, regrouperParOuvrage } from "./cahier-analyse.js";

const PDFJS = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs";
const PDFJS_WORKER = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
const SHEETJS = "https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs";

const r3 = (x) => Math.round(x * 1000) / 1000;
const lireNombre = (v) => Number(String(v).replace(/\s/g, "").replace(",", ".")) || 0;

// ---------- Fenêtre générique ----------
function ouvrirFenetre(html, large = true) {
  const voile = document.createElement("div");
  voile.className = "voile ouvert";
  voile.innerHTML = `<div class="fenetre" style="max-width:${large ? "1100px" : "640px"}">${html}</div>`;
  document.body.appendChild(voile);
  const fermer = () => voile.remove();
  voile.addEventListener("click", (e) => { if (e.target === voile || e.target.closest("[data-fermer]")) fermer(); });
  return { el: voile.firstElementChild, fermer };
}

// =============================================================
//  1. Import d'un cahier des détails
// =============================================================
export function ouvrirImportCahier(ajouterLignes) {
  const b = etat.biblio;
  const { el, fermer } = ouvrirFenetre(`
    <h2>Importer un cahier des détails</h2>
    <p class="aide" style="margin:0 0 14px">PDF des plans de ferraillage (Robot, Arche…) ou tableau Excel/CSV avec les colonnes
      <em>Élément, Type, Nombre, Béton (m3), Acier (kg), Coffrage (m2)</em>. Les quantités sont lues puis vous pouvez les vérifier avant de créer les lignes du DQE.</p>
    <div class="champ"><input type="file" id="ci-fichier" accept=".pdf,.xlsx,.xls,.csv"></div>
    <div id="ci-etat" class="aide" style="margin:0"></div>
    <div id="ci-resultat"></div>
    <div class="pied"><button class="btn secondaire" data-fermer>Annuler</button>
      <button class="btn" id="ci-valider" disabled>Ajouter au DQE</button></div>`);

  let res = null, choix = {};
  const parType = Object.fromEntries(b.ouvrages.filter(o => o.cahier).map(o => [o.cahier, o.id]));
  parType.longrine ||= parType.poutre;
  const ouvragesM3 = b.ouvrages.filter(o => o.unite === "m³");

  el.querySelector("#ci-fichier").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const info = el.querySelector("#ci-etat");
    info.textContent = "Lecture du fichier…";
    try {
      res = /\.pdf$/i.test(f.name) ? await lirePdf(f, (p, n) => info.textContent = `Lecture de la page ${p} / ${n}…`) : await lireTableau(f);
      if (!res.elements.length) throw new Error("Aucun élément avec un volume de béton n'a été trouvé.");
      res.elements.forEach((x, i) => { x.inclus = true; choix[i] = parType[x.type] || ""; });
      info.innerHTML = `<strong>${res.elements.length} élément(s)</strong> trouvé(s)${res.projet ? ` — ${echap(res.projet)}` : ""}` +
        (res.ignorees ? ` · ${res.ignorees} page(s) de suite ignorée(s) (déjà comptées)` : "") +
        `. Vérifiez surtout la colonne <strong>Nombre</strong> : c'est le nombre d'éléments identiques dans le bâtiment.`;
      rendreTableau();
      el.querySelector("#ci-valider").disabled = false;
    } catch (ex) {
      console.error(ex);
      info.innerHTML = `<span style="color:var(--rouge)">${echap(ex.message || ex)}</span>`;
      el.querySelector("#ci-resultat").innerHTML = "";
      el.querySelector("#ci-valider").disabled = true;
    }
  });

  function rendreTableau() {
    const opt = (sel) => `<option value="">— Ne pas reprendre —</option>` +
      ouvragesM3.map(o => `<option value="${o.id}" ${o.id === sel ? "selected" : ""}>${echap(o.nom)}</option>`).join("");
    el.querySelector("#ci-resultat").innerHTML = `
      <div style="overflow-x:auto;max-height:52vh;margin-top:10px">
      <table class="table-lignes table-import">
        <thead><tr><th style="width:34px"></th><th>Élément</th><th>Type</th><th>Section</th>
          <th style="width:80px">Nombre</th><th style="text-align:right">Béton m³</th><th style="text-align:right">Acier kg</th>
          <th style="text-align:right">kg/m³</th><th style="text-align:right">Coffrage m²</th><th style="min-width:230px">Ouvrage du sous-détail</th></tr></thead>
        <tbody>${res.elements.map((x, i) => `<tr>
          <td><input type="checkbox" data-i="${i}" data-f="inclus" ${x.inclus ? "checked" : ""}></td>
          <td><strong>${echap(x.nom)}</strong>${x.page ? `<br><small style="color:var(--gris)">p. ${x.page}${x.niveau ? " · " + echap(x.niveau) : ""}</small>` : ""}</td>
          <td>${echap(TYPES_CAHIER[x.type] || x.type)}</td>
          <td>${echap(x.section) || "—"}</td>
          <td><input type="number" min="0" step="1" data-i="${i}" data-f="nombre" value="${x.nombre}"></td>
          <td style="text-align:right">${x.beton.toLocaleString("fr-FR")}</td>
          <td style="text-align:right">${x.acier.toLocaleString("fr-FR")}</td>
          <td style="text-align:right">${x.beton ? Math.round(x.acier / x.beton) : "—"}</td>
          <td style="text-align:right">${x.coffrage.toLocaleString("fr-FR")}</td>
          <td><select data-i="${i}" data-f="ouvrage">${opt(choix[i])}</select></td>
        </tr>`).join("")}</tbody>
      </table></div>
      <div class="grille2" style="margin-top:12px;align-items:start">
        <div>
          <label class="case"><input type="radio" name="ci-acier" value="reel" checked> Acier : quantités réelles du cahier (recommandé)</label>
          <label class="case"><input type="radio" name="ci-acier" value="ratio"> Acier : ratio forfaitaire du sous-détail</label>
        </div>
        <div id="ci-apercu"></div>
      </div>`;
    majApercu();
  }

  const acierReel = () => el.querySelector('input[name="ci-acier"]:checked')?.value !== "ratio";
  function groupes() { return regrouperParOuvrage(res.elements, choix, b, acierReel()); }

  function majApercu() {
    const g = groupes();
    const O = Object.fromEntries(b.ouvrages.map(o => [o.id, o]));
    el.querySelector("#ci-apercu").innerHTML = g.length ? `<table class="table-lignes">
      <thead><tr><th>Ligne de DQE</th><th style="text-align:right">Qté m³</th><th style="text-align:right">P.U. vente</th></tr></thead>
      <tbody>${g.map(x => `<tr><td>${echap(O[x.ouvrageId].nom)}<br><small style="color:var(--gris)">${x.noms.length} élément(s) · acier ${nombre(x.acier)} kg</small></td>
        <td style="text-align:right">${r3(x.beton).toLocaleString("fr-FR")}</td>
        <td style="text-align:right">${nombre(puOuvrage(O[x.ouvrageId], b, x.acierRatio).pv)}</td></tr>`).join("")}</tbody></table>`
      : `<p class="aide">Aucun élément affecté à un ouvrage.</p>`;
  }

  el.addEventListener("input", (e) => {
    const t = e.target, i = Number(t.dataset.i);
    if (t.dataset.f === "nombre") res.elements[i].nombre = Math.max(0, Math.round(lireNombre(t.value)));
    else if (t.dataset.f === "inclus") res.elements[i].inclus = t.checked;
    else if (t.dataset.f === "ouvrage") choix[i] = t.value;
    else if (t.name !== "ci-acier") return;
    majApercu();
  });

  el.querySelector("#ci-valider").onclick = () => {
    const g = groupes();
    if (!g.length) { toast("Aucun élément à reprendre."); return; }
    const O = Object.fromEntries(b.ouvrages.map(o => [o.id, o]));
    const lignes = g.map(x => {
      const o = O[x.ouvrageId];
      const noms = x.noms.length > 8 ? x.noms.slice(0, 8).join(", ") + "…" : x.noms.join(", ");
      return {
        lot: o.lot || "Gros œuvre – Béton armé",
        ligne: {
          designation: `${o.nom} (${noms})`, unite: o.unite, quantite: r3(x.beton),
          pu: puOuvrage(o, b, x.acierRatio).pv, ouvrageId: o.id,
          ...(x.acierRatio != null ? { acierRatio: Math.round(x.acierRatio * 10000) / 10000 } : {})
        }
      };
    });
    ajouterLignes(lignes);
    fermer();
    toast(`${lignes.length} ligne(s) ajoutée(s) au DQE.`);
  };
}

async function lirePdf(fichier, progression) {
  const pdfjs = await import(PDFJS);
  // pdf.js charge lui-même son « worker » depuis le CDN (enveloppe locale si l'origine diffère)
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const docPdf = await pdfjs.getDocument({ data: new Uint8Array(await fichier.arrayBuffer()) }).promise;
  const pages = [];
  for (let p = 1; p <= docPdf.numPages; p++) {
    progression(p, docPdf.numPages);
    const tc = await (await docPdf.getPage(p)).getTextContent();
    pages.push({ numero: p, items: tc.items.map(i => ({ str: i.str, y: i.transform[5], taille: Math.hypot(i.transform[0], i.transform[1]) })) });
  }
  if (!pages.some(p => p.items.some(i => /B[ée]ton|Acier/i.test(i.str))))
    throw new Error("Ce PDF ne contient pas de texte lisible « Béton / Acier ». S'il s'agit d'un scan, exportez plutôt le métré en Excel.");
  return analyserCahierPdf(pages);
}

async function lireTableau(fichier) {
  const XLSX = await import(SHEETJS);
  const wb = XLSX.read(await fichier.arrayBuffer());
  for (const nom of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[nom], { header: 1, defval: "" });
    try { return analyserTableau(rows); } catch { /* feuille suivante */ }
  }
  throw new Error("Aucune feuille ne contient les colonnes « Béton » et « Acier ».");
}

// =============================================================
//  2. Ajout d'ouvrages de la bibliothèque
// =============================================================
export function ouvrirAjoutOuvrages(ajouterLignes) {
  const b = etat.biblio;
  const groupes = {};
  b.ouvrages.forEach(o => (groupes[o.lot || "Divers"] ||= []).push(o));
  const { el, fermer } = ouvrirFenetre(`
    <h2>Ajouter des ouvrages du sous-détail</h2>
    <p class="aide" style="margin:0 0 12px">Saisissez la quantité des ouvrages voulus. Le prix unitaire est le prix de vente (déboursé sec × K = ${String(b.coefK).replace(".", ",")}).</p>
    <div style="max-height:60vh;overflow-y:auto">
    <table class="table-lignes">
      <thead><tr><th>Ouvrage</th><th style="width:70px">Unité</th><th style="width:130px;text-align:right">P.U. vente</th><th style="width:120px">Quantité</th></tr></thead>
      <tbody>${Object.entries(groupes).map(([lot, liste]) => `
        <tr><td colspan="4" class="lot-titre">${echap(lot)}</td></tr>
        ${liste.map(o => `<tr><td>${echap(o.nom)}</td><td>${echap(o.unite)}</td>
          <td style="text-align:right">${nombre(puOuvrage(o, b).pv)}</td>
          <td><input type="number" step="any" min="0" data-oid="${o.id}"></td></tr>`).join("")}`).join("")}
      </tbody></table></div>
    <div class="pied"><button class="btn secondaire" data-fermer>Annuler</button><button class="btn" id="ao-valider">Ajouter au DQE</button></div>`, false);

  el.querySelector("#ao-valider").onclick = () => {
    const lignes = [...el.querySelectorAll("[data-oid]")]
      .map(inp => ({ o: b.ouvrages.find(x => x.id === inp.dataset.oid), q: lireNombre(inp.value) }))
      .filter(x => x.o && x.q > 0)
      .map(({ o, q }) => ({ lot: o.lot || "Divers", ligne: { designation: o.nom, unite: o.unite, quantite: q, pu: puOuvrage(o, b).pv, ouvrageId: o.id } }));
    if (!lignes.length) { toast("Saisissez au moins une quantité."); return; }
    ajouterLignes(lignes);
    fermer();
    toast(`${lignes.length} ouvrage(s) ajouté(s).`);
  };
}

// =============================================================
//  3. Total des matériaux (panneau sous les lots)
// =============================================================
function quantiteAffichee(l) {
  if (l.id === "ciment") return `${nombre(l.quantite)} kg <strong>≈ ${nombre(Math.ceil(l.quantite / (l.sac || 50)))} sacs de ${l.sac || 50} kg</strong>`;
  if (l.id === "acier") return `${nombre(l.quantite)} kg <strong>≈ ${(l.quantite / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} t</strong>`;
  if (l.unite === "u") return `<strong>${nombre(Math.ceil(l.quantite))} ${echap(l.unite)}</strong>`;
  return `<strong>${l.quantite.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${echap(l.unite)}</strong>`;
}

export function rendreMateriaux(conteneur, lots, titre) {
  const b = etat.biblio;
  if (!b) { conteneur.innerHTML = ""; return; }
  const r = besoinsDesLots(lots, b);
  if (!r.lignesLiees) {
    conteneur.innerHTML = `<div class="panneau"><h2>Total des matériaux</h2>
      <p class="aide" style="margin:0">Les matériaux sont calculés pour les lignes créées depuis le sous-détail ou un cahier des détails (repérées par 🧮).</p></div>`;
    return;
  }
  const mat = r.lignes.filter(l => l.categorie === "Matériau" && l.pu >= 0 && l.id !== "eau");
  const autres = r.lignes.filter(l => l.categorie !== "Matériau" && Math.round(l.montant) > 0);
  const marge = r.vente - r.ds;
  conteneur.innerHTML = `<div class="panneau">
    <div class="lot-tete" style="justify-content:space-between"><h2 style="margin:0">Total des matériaux du chantier</h2>
      <button type="button" class="btn secondaire petit" data-imprimer-materiaux>Imprimer la liste</button></div>
    <p class="aide" style="margin:6px 0 12px">Calculé sur ${r.lignesLiees} ligne(s) liée(s) au sous-détail. Les autres lignes ne sont pas comptées.</p>
    <div class="grille2" style="align-items:start">
      <table class="table-lignes"><thead><tr><th>Matériau</th><th style="text-align:right">Quantité</th><th style="text-align:right">Coût</th></tr></thead>
        <tbody>${mat.map(l => `<tr><td>${echap(l.nom)}</td><td style="text-align:right">${quantiteAffichee(l)}</td><td style="text-align:right">${nombre(l.montant)}</td></tr>`).join("")}</tbody></table>
      <table class="table-lignes"><thead><tr><th>Déboursé sec</th><th style="text-align:right">FCFA</th></tr></thead>
        <tbody>
          <tr><td>Matériaux</td><td style="text-align:right">${nombre(mat.reduce((s, l) => s + l.montant, 0))}</td></tr>
          ${autres.map(l => `<tr><td>${echap(l.nom)}</td><td style="text-align:right">${nombre(l.montant)}</td></tr>`).join("")}
          <tr class="ligne-total"><td>Total déboursé sec</td><td style="text-align:right">${nombre(r.ds)}</td></tr>
          <tr><td>Montant de vente de ces lignes</td><td style="text-align:right">${nombre(r.vente)}</td></tr>
          <tr class="ligne-total"><td>Marge brute (${(r.vente ? marge / r.vente * 100 : 0).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % du prix de vente)</td><td style="text-align:right">${nombre(marge)}</td></tr>
        </tbody></table>
    </div></div>`;
  conteneur.querySelector("[data-imprimer-materiaux]").onclick = () => imprimerMateriaux(mat, titre);
}

function imprimerMateriaux(mat, titre) {
  const s = etat.societe;
  const w = window.open("", "_blank");
  if (!w) { toast("Autorisez les fenêtres pop-up pour imprimer."); return; }
  w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><title>Matériaux — ${echap(titre)}</title>
    <style>body{font-family:Arial,sans-serif;font-size:13px;margin:30px;color:#222}h1{font-size:18px;margin:0 0 4px}
    table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border:1px solid #bbb;padding:7px 9px}th{background:#f3ebe5;text-align:left}
    .r{text-align:right}.ent{color:#8a3c1c;font-weight:bold;font-size:16px}</style></head><body>
    <div class="ent">${echap(s.raisonSociale)}</div><div>${echap(s.adresse)} — ${echap(s.telephone)}</div>
    <h1 style="margin-top:20px">Liste des matériaux</h1><div>${echap(titre)}</div>
    <table><thead><tr><th>Matériau</th><th class="r">Quantité</th><th class="r">Coût estimé (FCFA)</th></tr></thead>
    <tbody>${mat.map(l => `<tr><td>${echap(l.nom)}</td><td class="r">${quantiteAffichee(l)}</td><td class="r">${nombre(l.montant)}</td></tr>`).join("")}
    <tr><th colspan="2">Total matériaux</th><th class="r">${nombre(mat.reduce((x, l) => x + l.montant, 0))}</th></tr></tbody></table>
    <script>window.onload=()=>window.print()<\/script></body></html>`);
  w.document.close();
}
