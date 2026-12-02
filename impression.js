// =============================================================
//  CRM NBC — Impression des DQE et des devis (ouvre une fenêtre et lance l'impression)
// =============================================================
import { echap, nombre, dateFr, montantLigne, sousTotalLot, calculTaxes, enLettres } from "./commun.js";

export function imprimer({ type, d, societe: s, client: c }) {
  const estFacture = type === "factures";
  const estDevis = type === "devis" || estFacture;   // documents avec taxes
  const titre = estFacture ? (d.typeFacture || "Facture").toUpperCase() : type === "devis" ? "DEVIS" : "DÉTAIL QUANTITATIF ESTIMATIF";
  const paye = estFacture ? (d.paiements || []).reduce((x, p) => x + (Number(p.montant) || 0), 0) : 0;
  const t = calculTaxes(d);
  const nl = (txt) => echap(txt).replace(/\n/g, "<br>");

  const lignesHTML = (d.lots || []).map((lot, l) => `
    <tr class="lot"><td>${l + 1}</td><td colspan="5">${echap(lot.nom || `Lot ${l + 1}`)}</td></tr>
    ${(lot.lignes || []).map((li, i) => `
      <tr>
        <td class="c">${l + 1}.${i + 1}</td>
        <td>${echap(li.designation)}</td>
        <td class="c">${echap(li.unite)}</td>
        <td class="r">${Number(li.quantite || 0).toLocaleString("fr-FR")}</td>
        <td class="r">${nombre(li.pu)}</td>
        <td class="r">${nombre(montantLigne(li))}</td>
      </tr>`).join("")}
    <tr class="st"><td></td><td colspan="4">Sous-total ${echap(lot.nom || `lot ${l + 1}`)}</td><td class="r">${nombre(sousTotalLot(lot))}</td></tr>
  `).join("");

  const recap = (d.lots || []).map((lot, l) => `
    <tr><td>Lot ${l + 1} — ${echap(lot.nom)}</td><td class="r">${nombre(sousTotalLot(lot))}</td></tr>`).join("");

  const totaux = estDevis ? `
    <tr class="tot"><td>Total hors taxes (HT)</td><td class="r">${nombre(t.ht)} FCFA</td></tr>
    ${d.appliquerTVA ? `<tr><td>TVA (${d.tauxTVA} %)</td><td class="r">${nombre(t.tva)} FCFA</td></tr>` : ""}
    ${d.appliquerAIB ? `<tr><td>AIB (${d.tauxAIB} %)</td><td class="r">${nombre(t.aib)} FCFA</td></tr>` : ""}
    <tr class="ttc"><td>${d.appliquerTVA || d.appliquerAIB ? "Total TTC" : "Total net à payer"}</td><td class="r">${nombre(t.ttc)} FCFA</td></tr>
    ${estFacture && paye > 0 ? `<tr><td>Déjà réglé</td><td class="r">${nombre(paye)} FCFA</td></tr>
      <tr class="tot"><td>Reste à payer</td><td class="r">${nombre(Math.max(0, t.ttc - paye))} FCFA</td></tr>` : ""}`
    : `<tr class="ttc"><td>Montant total estimatif (HT)</td><td class="r">${nombre(t.ht)} FCFA</td></tr>`;

  const montantFinal = estDevis ? t.ttc : t.ht;
  const lettres = enLettres(montantFinal);
  const mention = estFacture
    ? `Arrêtée la présente facture à la somme de : <strong>${lettres.charAt(0).toUpperCase() + lettres.slice(1)} (${nombre(montantFinal)}) francs CFA ${d.appliquerTVA || d.appliquerAIB ? "TTC" : ""}</strong>.`
    : estDevis
    ? `Arrêté le présent devis à la somme de : <strong>${lettres.charAt(0).toUpperCase() + lettres.slice(1)} (${nombre(montantFinal)}) francs CFA ${d.appliquerTVA || d.appliquerAIB ? "TTC" : ""}</strong>.`
    : `Arrêté le présent détail quantitatif estimatif à la somme de : <strong>${lettres.charAt(0).toUpperCase() + lettres.slice(1)} (${nombre(montantFinal)}) francs CFA HT</strong>.`;

  const html = `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
<title>${titre} ${echap(d.numero || "")}</title>
<style>
  @page { size: A4; margin: 14mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, sans-serif; font-size: 11pt; color: #222; margin: 0; }
  .tete { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #b5532a; padding-bottom: 10px; }
  .soc .nom { font-size: 18pt; font-weight: 800; color: #b5532a; }
  .soc .slogan { color: #4f6b3a; font-size: 9.5pt; font-weight: 600; margin-bottom: 4px; }
  .soc div { font-size: 9.5pt; line-height: 1.4; }
  .doc { text-align: right; }
  .doc .titre { font-size: ${type === "devis" || (estFacture && titre.length < 12) ? "22pt" : "14pt"}; font-weight: 800; letter-spacing: .04em; }
  .doc div { font-size: 10pt; line-height: 1.5; }
  .bloc { display: flex; gap: 16px; margin: 14px 0; }
  .bloc > div { flex: 1; border: 1px solid #ddd; border-radius: 6px; padding: 8px 12px; font-size: 10pt; line-height: 1.45; }
  .bloc .lib { font-size: 8.5pt; text-transform: uppercase; color: #777; font-weight: 700; letter-spacing: .05em; }
  table { width: 100%; border-collapse: collapse; margin-top: 6px; }
  th, td { border: 1px solid #ccc; padding: 5px 7px; font-size: 9.5pt; vertical-align: top; }
  th { background: #b5532a; color: #fff; font-size: 9pt; text-transform: uppercase; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  tr.lot td { background: #f6e7df; font-weight: 700; }
  tr.st td { background: #fbf6f2; font-weight: 600; font-style: italic; }
  .recap { width: 60%; margin-left: auto; margin-top: 14px; }
  .recap td { font-size: 10pt; }
  .recap tr.tot td { font-weight: 700; border-top: 2px solid #999; }
  .recap tr.ttc td { background: #b5532a; color: #fff; font-weight: 800; font-size: 11pt; }
  .mention { margin: 14px 0; font-size: 10pt; }
  .conditions { font-size: 9.5pt; border-top: 1px solid #ddd; padding-top: 8px; line-height: 1.5; }
  .signatures { display: flex; justify-content: space-between; margin-top: 26px; font-size: 10pt; }
  .signatures div { width: 45%; text-align: center; height: 90px; }
  .pied { margin-top: 18px; border-top: 1px solid #ddd; padding-top: 6px; font-size: 8.5pt; color: #666; text-align: center; }
  thead { display: table-header-group; } tr { page-break-inside: avoid; }
</style></head><body>
  <div class="tete">
    <div class="soc">
      <div class="nom">${echap(s.raisonSociale)}</div>
      ${s.slogan ? `<div class="slogan">${echap(s.slogan)}</div>` : ""}
      <div>${echap(s.adresse)}</div>
      <div>Tél. : ${echap(s.telephone)} — ${echap(s.email)}</div>
      ${s.rccm || s.ifu ? `<div>${s.rccm ? "RCCM : " + echap(s.rccm) : ""}${s.rccm && s.ifu ? " — " : ""}${s.ifu ? "IFU : " + echap(s.ifu) : ""}</div>` : ""}
    </div>
    <div class="doc">
      <div class="titre">${titre}</div>
      <div><strong>N° ${echap(d.numero || "PROVISOIRE")}</strong></div>
      <div>Date : ${dateFr(d.date)}</div>
      ${type === "devis" && d.validite ? `<div>Validité : ${echap(d.validite)} jours</div>` : ""}
      ${estFacture && d.echeance ? `<div>Échéance : ${dateFr(d.echeance)}</div>` : ""}
      ${estFacture && d.devisNumero ? `<div>Réf. devis : ${echap(d.devisNumero)}</div>` : ""}
      ${estDevis && d.dqeNumero ? `<div>Réf. DQE : ${echap(d.dqeNumero)}</div>` : ""}
    </div>
  </div>

  <div class="bloc">
    <div>
      <div class="lib">Client</div>
      <strong>${echap(c?.nom || d.clientNom || "")}</strong><br>
      ${c?.contact ? `À l'attention de : ${echap(c.contact)}${c.fonction ? ", " + echap(c.fonction) : ""}<br>` : ""}
      ${c?.adresse || c?.ville ? `${echap([c.adresse, c.ville].filter(Boolean).join(", "))}<br>` : ""}
      ${c?.telephone ? `Tél. : ${echap(c.telephone)}<br>` : ""}
      ${c?.email ? `${echap(c.email)}<br>` : ""}
      ${c?.ifu ? `IFU : ${echap(c.ifu)}` : ""}
    </div>
    <div>
      <div class="lib">Objet</div>
      <strong>${echap(d.objet || "")}</strong><br>
      ${d.lieu ? `Lieu des travaux : ${echap(d.lieu)}` : ""}
    </div>
  </div>

  <table>
    <thead><tr><th style="width:48px">N°</th><th>Désignation</th><th style="width:48px">U</th><th style="width:70px">Qté</th><th style="width:95px">P.U. (FCFA)</th><th style="width:110px">Montant (FCFA)</th></tr></thead>
    <tbody>${lignesHTML}</tbody>
  </table>

  <table class="recap">
    ${(d.lots || []).length > 1 ? recap : ""}
    ${totaux}
  </table>

  <p class="mention">${mention}</p>

  ${estDevis && d.conditions ? `<div class="conditions"><strong>${estFacture ? "Conditions de paiement" : "Conditions"}</strong><br>${nl(d.conditions)}</div>` : ""}
  ${d.notes ? `<div class="conditions"><strong>Observations</strong><br>${nl(d.notes)}</div>` : ""}

  ${estFacture ? `<div class="signatures"><div></div><div>Pour ${echap(s.raisonSociale)}<br><small>La Direction</small></div></div>` : ""}
  ${type === "devis" ? `<div class="signatures">
    <div>Le client<br><small>(« Bon pour accord », date et signature)</small></div>
    <div>Pour ${echap(s.raisonSociale)}<br><small>La Direction</small></div>
  </div>` : ""}

  <div class="pied">${echap(s.raisonSociale)} — ${echap(s.adresse)} — ${echap(s.telephone)}${s.banque ? "<br>Coordonnées bancaires : " + echap(s.banque) : ""}</div>
  <script>window.onload = () => setTimeout(() => window.print(), 250);<\/script>
</body></html>`;

  const w = window.open("", "_blank");
  if (!w) { alert("Autorisez les fenêtres pop-up pour ce site afin d'imprimer."); return; }
  w.document.open();
  w.document.write(html);
  w.document.close();
}
