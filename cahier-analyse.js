// =============================================================
//  CRM NBC — Lecture d'un cahier des détails (plans de ferraillage
//  exportés en PDF par Autodesk Robot / Arche…) et d'un tableau Excel.
//  Module sans affichage : reçoit le texte des pages, rend les éléments.
// =============================================================

const num = (s) => Number(String(s).replace(/\s/g, "").replace(",", ".")) || 0;

// Détermine le type d'élément à partir d'un intitulé (titre de section ou nom)
export function typeDepuisTexte(t) {
  const s = String(t || "").toUpperCase().replace(/\s+/g, " ");
  if (/SEMELLE|FONDATION|SEMELLES/.test(s)) return "semelle";
  if (/LONGRINE/.test(s)) return "longrine";
  if (/POTEAU/.test(s)) return "poteau";
  if (/POUTRE/.test(s)) return "poutre";
  if (/RAIDIS|CHA[IÎ]NAGE|LINTEAU/.test(s)) return "raidisseur";
  if (/DALLE|DALLAGE|PLANCHER/.test(s)) return "dalle";
  if (/ESCALIER|MARCHE|PAILLASSE/.test(s)) return "escalier";
  return "";
}
function typeDepuisNom(nom) {
  const n = String(nom || "").toUpperCase().trim();
  if (/^S\d|^S[A-Z]?\d|^SF|^SEM/.test(n)) return "semelle";
  if (/^L(G|O)?\d|^LR/.test(n)) return "longrine";
  if (/^P(O|T)?\d|^POT/.test(n)) return "poteau";
  if (/^(PP|PO|PS|PT|N)\d|^PP|^POU|^A\d/.test(n)) return "poutre";
  if (/^R\d|^CH/.test(n)) return "raidisseur";
  if (/^D\d|^DA/.test(n)) return "dalle";
  return "";
}

/**
 * pages : [{ numero, items: [{ str, y, taille }] }]  (y = hauteur sur la page, taille = corps du texte)
 * Rend { elements: [...], projet, pagesLues, ignorees }
 */
export function analyserCahierPdf(pages) {
  const elements = [];
  let typeCourant = "";
  let precedent = null;
  const projets = {};
  let ignorees = 0;

  for (const p of pages) {
    const items = p.items.filter(i => i.str && i.str.trim());
    const texte = items.map(i => i.str.trim()).join(" | ");
    const beton = texte.match(/B[ée]ton\s*:?[^=|]*=\s*([\d.,]+)\s*m3/i);
    const aciers = [...texte.matchAll(/Acier[^=|]*=\s*([\d.,]+)\s*kg/gi)].map(m => num(m[1]));

    // Page de titre de section (ex. « SEMELLES », « POTEAUX RDC »)
    if (!beton && !aciers.length) {
      const grands = items.filter(i => i.taille >= 20).map(i => i.str.trim()).join("");
      const t = typeDepuisTexte(grands || texte);
      if (t) typeCourant = t;
      continue;
    }
    if (!beton) { ignorees++; continue; }

    const coffrage = texte.match(/coffrage\s*=\s*([\d.,]+)\s*m2/i);
    const nombre = texte.match(/Nombre\s*:?\s*(\d+)/i);
    const section = texte.match(/Section\s+([\dx.,X ]+?)(?:\s*\||$)/);

    // Cartouche : textes en gros caractères en bas de page → [niveau, projet, nom]
    const cartouche = items
      .filter(i => i.y < 130 && i.taille >= 14)
      .map(i => i.str.trim())
      .filter(s => !/^(Section|Page|Nombre|Tél|Fax|Echelle|Enrobage|Densité|Surface|Acier|B[ée]ton)/i.test(s));
    const nom = cartouche.length ? cartouche[cartouche.length - 1] : `Élément p.${p.numero}`;
    const niveau = cartouche.length >= 2 ? cartouche[0] : "";
    if (cartouche.length > 2) { const pj = cartouche.slice(1, -1).join(" "); projets[pj] = (projets[pj] || 0) + 1; }

    const el = {
      nom, niveau,
      section: section ? section[1].trim() : "",
      nombre: nombre ? Number(nombre[1]) : 1,
      beton: num(beton[1]),
      acier: Math.round(aciers.reduce((s, a) => s + a, 0) * 100) / 100,
      coffrage: coffrage ? num(coffrage[1]) : 0,
      type: typeCourant || typeDepuisTexte(niveau) || typeDepuisNom(nom) || "autre",
      page: p.numero
    };

    // Page de suite d'un même élément (même nom, mêmes quantités) : ne pas compter deux fois
    if (precedent && precedent.nom === el.nom && precedent.beton === el.beton && precedent.acier === el.acier) {
      ignorees++; continue;
    }
    elements.push(el);
    precedent = el;
  }
  const projet = Object.entries(projets).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  return { elements, projet, pagesLues: pages.length, ignorees };
}

/**
 * Tableau Excel / CSV : une ligne par élément.
 * En-têtes reconnus (dans n'importe quel ordre) : Élément/Nom/Désignation, Type/Catégorie,
 * Nombre/Nb, Béton (m3), Acier (kg), Coffrage (m2), Section, Niveau.
 * rows : tableau de tableaux (première ligne utile = en-têtes)
 */
export function analyserTableau(rows) {
  const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  const iEntete = rows.findIndex(r => r.some(c => /beton/.test(norm(c))) && r.some(c => /acier/.test(norm(c))));
  if (iEntete < 0) throw new Error("Colonnes « Béton » et « Acier » introuvables dans le tableau.");
  const ent = rows[iEntete].map(norm);
  const col = (re) => ent.findIndex(e => re.test(e));
  const c = {
    nom: col(/^(element|nom|designation|repere|ref)/), type: col(/^(type|categorie|famille)/),
    nombre: col(/^(nombre|nb|qte|quantite)/), beton: col(/beton/), acier: col(/acier/),
    coffrage: col(/coffrage/), section: col(/section/), niveau: col(/niveau/)
  };
  const elements = [];
  let typeCourant = "";
  for (const r of rows.slice(iEntete + 1)) {
    const v = (k) => c[k] >= 0 ? r[c[k]] : "";
    const beton = num(v("beton")), acier = num(v("acier"));
    const nom = String(v("nom") || "").trim();
    if (!beton && !acier) { const t = typeDepuisTexte(r.join(" ")); if (t) typeCourant = t; continue; }
    elements.push({
      nom: nom || `Ligne ${elements.length + 1}`,
      niveau: String(v("niveau") || "").trim(),
      section: String(v("section") || "").trim(),
      nombre: num(v("nombre")) || 1,
      beton, acier, coffrage: num(v("coffrage")),
      type: typeDepuisTexte(v("type")) || typeCourant || typeDepuisNom(nom) || "autre"
    });
  }
  return { elements, projet: "", pagesLues: 0, ignorees: 0 };
}

// Regroupe les éléments par ouvrage → lignes de DQE
// choix : { [index élément]: idOuvrage }, acierReel : true = quantités du cahier
export function regrouperParOuvrage(elements, choix, b, acierReel = true) {
  const groupes = new Map();
  elements.forEach((el, i) => {
    const oid = choix[i];
    if (!oid || !el.inclus) return;
    const g = groupes.get(oid) || { ouvrageId: oid, beton: 0, acier: 0, coffrage: 0, noms: [] };
    const n = Number(el.nombre) || 0;
    g.beton += el.beton * n; g.acier += el.acier * n; g.coffrage += el.coffrage * n;
    g.noms.push(n > 1 ? `${el.nom} ×${n}` : el.nom);
    groupes.set(oid, g);
  });
  return [...groupes.values()].filter(g => g.beton > 0).map(g => ({
    ...g, acierRatio: acierReel ? g.acier / g.beton : null
  }));
}
