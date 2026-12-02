// =============================================================
//  CRM NBC — Sous-détails des prix : bibliothèque par défaut et calculs
//  (module sans affichage : utilisable aussi pour les tests)
//
//  Principe :
//   - une RESSOURCE = un prix de base (matériau, matériel, main-d'œuvre) ;
//   - un OUVRAGE = une recette : quantités de ressources pour 1 unité d'ouvrage ;
//   - déboursé sec (DS) = Σ quantité × prix de base ;
//   - prix de vente = DS × K (coefficient de vente).
// =============================================================

export const VERSION_BIBLIO = 1;

// Valeurs reprises du fichier « Sous-détails des Prix Unitaire.xls »
export const BIBLIO_DEFAUT = {
  version: VERSION_BIBLIO,
  coefK: 1.30,
  ressources: [
    // Matériaux
    { id: "ciment", nom: "Ciment", unite: "kg", categorie: "Matériau", pu: 82, sac: 50 },
    { id: "sable", nom: "Sable", unite: "m³", categorie: "Matériau", pu: 7500 },
    { id: "gravier", nom: "Gravier", unite: "m³", categorie: "Matériau", pu: 17000 },
    { id: "acier", nom: "Acier HA (moyenne Ø6–14)", unite: "kg", categorie: "Matériau", pu: 715 },
    { id: "eau", nom: "Eau", unite: "m³", categorie: "Matériau", pu: 0 },
    { id: "sikalite", nom: "Sikalite", unite: "sachet", categorie: "Matériau", pu: 2000 },
    { id: "agglo15p", nom: "Agglo de 15 plein", unite: "u", categorie: "Matériau", pu: 415 },
    { id: "agglo20p", nom: "Agglo de 20 plein", unite: "u", categorie: "Matériau", pu: 585 },
    { id: "agglo15c", nom: "Agglo de 15 creux", unite: "u", categorie: "Matériau", pu: 350 },
    { id: "tc15", nom: "Brique terre cuite 15 creux", unite: "u", categorie: "Matériau", pu: 440 },
    { id: "tc20", nom: "Brique terre cuite 20 creux", unite: "u", categorie: "Matériau", pu: 660 },
    { id: "planche", nom: "Planches", unite: "m³", categorie: "Matériau", pu: 80000 },
    { id: "perche", nom: "Perches", unite: "pied", categorie: "Matériau", pu: 1200 },
    { id: "tole", nom: "Feuilles de tôle", unite: "u", categorie: "Matériau", pu: 2500 },
    { id: "pointe", nom: "Pointes", unite: "kg", categorie: "Matériau", pu: 1000 },
    // Matériel
    { id: "betonniere", nom: "Bétonnière", unite: "u", categorie: "Matériel", pu: 0 },
    { id: "vibreur", nom: "Vibreur", unite: "u", categorie: "Matériel", pu: 130 },
    // Main-d'œuvre
    { id: "mo_coffrage", nom: "Main-d'œuvre coffrage (par m³ de béton)", unite: "m³", categorie: "Main-d'œuvre", pu: 2250 },
    { id: "mo_ferraillage", nom: "Main-d'œuvre ferraillage (par m³ de béton)", unite: "m³", categorie: "Main-d'œuvre", pu: 2250 },
    { id: "mo_beton", nom: "Main-d'œuvre bétonnage (par m³ de béton)", unite: "m³", categorie: "Main-d'œuvre", pu: 4500 },
    { id: "mo_mur", nom: "Main-d'œuvre maçonnerie de murs", unite: "m²", categorie: "Main-d'œuvre", pu: 600 },
    { id: "mo_enduit", nom: "Main-d'œuvre enduit", unite: "m²", categorie: "Main-d'œuvre", pu: 1000 },
    // Divers (installation de chantier)
    { id: "plans", nom: "Tirage et multiplication des plans", unite: "ens", categorie: "Divers", pu: 50000 },
    { id: "eau_chantier", nom: "Stockage d'eau (forage + tank + tuyauterie)", unite: "ens", categorie: "Divers", pu: 500000 },
    { id: "repli", nom: "Installation du matériel et repli", unite: "ens", categorie: "Divers", pu: 100000 }
  ],
  ouvrages: [
    { id: "installation", nom: "Installation de chantier", unite: "ens", lot: "Installation de chantier", cahier: "",
      composants: [["planche", 3], ["perche", 50], ["tole", 30], ["pointe", 5], ["plans", 1], ["eau_chantier", 1], ["repli", 1]] },
    { id: "b150", nom: "Béton de propreté dosé à 150 kg/m³", unite: "m³", lot: "Fondations", cahier: "",
      composants: [["ciment", 150], ["gravier", 0.8], ["sable", 0.4], ["betonniere", 3], ["eau", 0.051], ["mo_beton", 1]] },
    { id: "b300_semelles", nom: "Béton armé dosé à 300 kg/m³ pour semelles", unite: "m³", lot: "Fondations", cahier: "semelle",
      composants: [["ciment", 300], ["gravier", 0.8], ["acier", 37], ["sable", 0.4], ["betonniere", 6], ["vibreur", 6], ["eau", 0.102],
        ["mo_coffrage", 1], ["mo_ferraillage", 1], ["mo_beton", 1]] },
    { id: "soub_agglo15", nom: "Mur de soubassement en agglos de 15 pleins", unite: "m²", lot: "Fondations", cahier: "",
      composants: [["agglo15p", 13], ["ciment", 8.75], ["sable", 0.035], ["mo_mur", 1]] },
    { id: "soub_agglo20", nom: "Mur de soubassement en agglos de 20 pleins", unite: "m²", lot: "Fondations", cahier: "",
      composants: [["agglo20p", 13], ["ciment", 8.75], ["sable", 0.035], ["mo_mur", 1]] },
    { id: "b250_dallage", nom: "Forme de dallage en béton dosé à 250 kg/m³", unite: "m³", lot: "Fondations", cahier: "dalle",
      composants: [["ciment", 250], ["gravier", 0.8], ["acier", 28], ["sable", 0.4], ["betonniere", 5], ["vibreur", 5], ["eau", 0.119],
        ["mo_ferraillage", 1], ["mo_beton", 1]] },
    { id: "b350_poteaux", nom: "Béton armé dosé à 350 kg/m³ pour poteaux", unite: "m³", lot: "Gros œuvre – Béton armé", cahier: "poteau",
      composants: [["ciment", 350], ["gravier", 0.8], ["acier", 141], ["sable", 0.4], ["betonniere", 7], ["vibreur", 7], ["eau", 0.119],
        ["mo_coffrage", 1], ["mo_ferraillage", 1], ["mo_beton", 1]] },
    { id: "b350_poutres", nom: "Béton armé dosé à 350 kg/m³ pour poutres", unite: "m³", lot: "Gros œuvre – Béton armé", cahier: "poutre",
      composants: [["ciment", 350], ["gravier", 0.8], ["acier", 115], ["sable", 0.4], ["betonniere", 7], ["vibreur", 7], ["eau", 0.119],
        ["mo_coffrage", 1], ["mo_ferraillage", 1], ["mo_beton", 1]] },
    { id: "b350_raidisseurs", nom: "Béton armé dosé à 350 kg/m³ pour raidisseurs et chaînages", unite: "m³", lot: "Gros œuvre – Béton armé", cahier: "raidisseur",
      composants: [["ciment", 350], ["gravier", 0.8], ["acier", 139], ["sable", 0.4], ["betonniere", 7], ["vibreur", 7], ["eau", 0.119],
        ["mo_coffrage", 1], ["mo_ferraillage", 1], ["mo_beton", 1]] },
    { id: "b350_marches", nom: "Béton armé dosé à 350 kg/m³ pour marches", unite: "m³", lot: "Gros œuvre – Béton armé", cahier: "escalier",
      composants: [["ciment", 350], ["gravier", 0.8], ["acier", 10], ["sable", 0.4], ["betonniere", 7], ["vibreur", 7], ["eau", 0.119],
        ["mo_ferraillage", 1], ["mo_beton", 1]] },
    { id: "elev_agglo15c", nom: "Mur en élévation en agglos de 15 creux", unite: "m²", lot: "Gros œuvre – Maçonnerie", cahier: "",
      composants: [["agglo15c", 13], ["ciment", 8.75], ["sable", 0.035], ["mo_mur", 1]] },
    { id: "elev_tc15", nom: "Mur en élévation en briques de terre cuite de 15 creuses", unite: "m²", lot: "Élévation en briques de terre cuite", cahier: "",
      composants: [["tc15", 15], ["ciment", 8.75], ["sable", 0.035], ["mo_mur", 1]] },
    { id: "elev_tc20", nom: "Mur en élévation en briques de terre cuite de 20 creuses", unite: "m²", lot: "Élévation en briques de terre cuite", cahier: "",
      composants: [["tc20", 15], ["ciment", 8.75], ["sable", 0.035], ["mo_mur", 1]] },
    { id: "enduit_int", nom: "Enduit intérieur au mortier dosé à 500 kg/m³ (2 cm)", unite: "m²", lot: "Enduits – Peinture", cahier: "",
      composants: [["ciment", 10], ["sable", 0.02], ["eau", 0.0034], ["mo_enduit", 1]] },
    { id: "enduit_ext", nom: "Enduit extérieur au mortier dosé à 500 kg/m³ avec Sikalite (2 cm)", unite: "m²", lot: "Enduits – Peinture", cahier: "",
      composants: [["ciment", 10], ["sable", 0.02], ["sikalite", 0.2], ["eau", 0.0034], ["mo_enduit", 1]] }
  ].map(o => ({ ...o, composants: o.composants.map(([ressource, quantite]) => ({ ressource, quantite })) }))
};

// Types d'éléments reconnus dans un cahier des détails
export const TYPES_CAHIER = {
  semelle: "Semelles", longrine: "Longrines", poteau: "Poteaux", poutre: "Poutres",
  raidisseur: "Raidisseurs / chaînages / linteaux", dalle: "Dalles / dallages", escalier: "Escaliers / marches", autre: "Autres"
};

// ---------- Calculs ----------
const ressourcesParId = (b) => Object.fromEntries((b.ressources || []).map(r => [r.id, r]));

// Déboursé sec d'une unité d'ouvrage. acierRatio (kg par unité) remplace le ratio d'acier de la recette.
export function deboursOuvrage(o, b, acierRatio = null) {
  const R = ressourcesParId(b);
  return (o.composants || []).reduce((s, c) => {
    const r = R[c.ressource];
    if (!r) return s;
    const q = (c.ressource === "acier" && acierRatio != null) ? acierRatio : Number(c.quantite) || 0;
    return s + q * (Number(r.pu) || 0);
  }, 0);
}

export const prixVente = (ds, b) => Math.round(ds * (Number(b.coefK) || 1));

// Ajoute l'acier réel si la recette n'en contient pas (cas d'un ouvrage personnalisé)
export function puOuvrage(o, b, acierRatio = null) {
  let ds = deboursOuvrage(o, b, acierRatio);
  if (acierRatio != null && !(o.composants || []).some(c => c.ressource === "acier")) {
    ds += acierRatio * (Number(ressourcesParId(b).acier?.pu) || 0);
  }
  return { ds, pv: prixVente(ds, b) };
}

// Quantités de ressources pour toutes les lignes liées à un ouvrage de la bibliothèque
export function besoinsDesLots(lots, b) {
  const R = ressourcesParId(b);
  const O = Object.fromEntries((b.ouvrages || []).map(o => [o.id, o]));
  const besoins = {};   // id ressource -> quantité
  let ds = 0, vente = 0, lignesLiees = 0;
  for (const lot of lots || []) for (const li of lot.lignes || []) {
    const o = O[li.ouvrageId];
    if (!o) continue;
    const q = Number(li.quantite) || 0;
    const ratio = li.acierRatio ?? null;
    lignesLiees++;
    vente += q * (Number(li.pu) || 0);
    ds += q * puOuvrage(o, b, ratio).ds;
    let acierVu = false;
    for (const c of o.composants || []) {
      if (!R[c.ressource]) continue;
      let qc = Number(c.quantite) || 0;
      if (c.ressource === "acier") { acierVu = true; if (ratio != null) qc = ratio; }
      besoins[c.ressource] = (besoins[c.ressource] || 0) + q * qc;
    }
    if (ratio != null && !acierVu) besoins.acier = (besoins.acier || 0) + q * ratio;
  }
  const lignes = Object.entries(besoins)
    .filter(([id, q]) => q > 0 && R[id])
    .map(([id, q]) => ({ ...R[id], quantite: q, montant: q * (Number(R[id].pu) || 0) }));
  return { lignes, ds, vente, lignesLiees };
}
