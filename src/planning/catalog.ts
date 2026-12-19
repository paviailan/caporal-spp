import type { ExamTrack } from "./types";
import type { ProgramChapter } from "./program";

export interface CatalogSource {
  id: string;
  title: string;
  url: string;
  reference: string;
  publishedAt: string;
  effectiveFrom: string;
  verifiedAt: string;
}

export interface PedagogicalChapter {
  id: string;
  title: string;
  learningObjectives: string[];
  learningObjectiveIds: string[];
  estimatedMinutes: number;
  importance: 1 | 2 | 3 | 4 | 5;
  prerequisiteIds: string[];
  /** Internal editorial grouping; never an official regulatory heading. */
  pedagogicalCode?: "INC" | "SAP" | "DIV" | "TOP" | "ADM";
}

export interface PedagogicalDomain {
  id: string;
  track: ExamTrack;
  officialLabel: string;
  officialReference: string;
  scope: "official-program" | "exam-skill-derived";
  pedagogicalNote: string;
  requiresExpertValidation: boolean;
  sourceIds: string[];
  chapters: PedagogicalChapter[];
}

export interface TrackPedagogicalCatalog {
  track: ExamTrack;
  version: string;
  verifiedAt: string;
  sources: CatalogSource[];
  domains: PedagogicalDomain[];
}

const DECREE: CatalogSource = {
  id: "decree-2020-1474-article-2",
  title: "Décret n° 2020-1474 du 30 novembre 2020",
  url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580186",
  reference: "Article 2 — épreuves d'admissibilité des concours externes de caporal",
  publishedAt: "2020-12-01",
  effectiveFrom: "2021-05-17",
  verifiedAt: "2026-12-04"
};

const ORDER_MATHS: CatalogSource = {
  id: "order-2020-1474-article-1",
  title: "Arrêté du 30 novembre 2020 relatif aux programmes des concours et examens professionnels des SPP",
  url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580333",
  reference: "Article 1 — programme du QCM de mathématiques",
  publishedAt: "2020-12-01",
  effectiveFrom: "2020-12-02",
  verifiedAt: "2026-12-04"
};

const ORDER_SPV: CatalogSource = {
  id: "order-2020-1474-article-2",
  title: "Arrêté du 30 novembre 2020 relatif aux programmes des concours et examens professionnels des SPP",
  url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580333",
  reference: "Article 2 — programme du QCM sur les activités et compétences de l'équipier SPV",
  publishedAt: "2020-12-01",
  effectiveFrom: "2020-12-02",
  verifiedAt: "2026-12-04"
};

const chapter = (
  id: string,
  title: string,
  learningObjectives: string[],
  estimatedMinutes: number,
  importance: 1 | 2 | 3 | 4 | 5,
  prerequisiteIds: string[] = [],
  pedagogicalCode?: PedagogicalChapter["pedagogicalCode"]
): PedagogicalChapter => ({
  id, title, learningObjectives,
  learningObjectiveIds: learningObjectives.map((_, index) => `${id}-OBJ-${String(index + 1).padStart(2, "0")}`),
  estimatedMinutes, importance, prerequisiteIds,
  ...(pedagogicalCode ? { pedagogicalCode } : {})
});

const TEXT_DOMAIN = (track: ExamTrack): PedagogicalDomain => ({
  id: "text-document",
  track,
  officialLabel: "Questionnaire à partir d'un texte ou dossier documentaire",
  officialReference: "Décret n° 2020-1474, article 2, 1° : repérer et analyser les informations contenues dans un texte",
  scope: "exam-skill-derived",
  requiresExpertValidation: false,
  pedagogicalNote: "Le décret définit l'objectif de l'épreuve mais ne publie pas une liste de chapitres. Les chapitres ci-dessous sont des compétences de lecture et d'analyse proposées à titre pédagogique.",
  sourceIds: [DECREE.id],
  chapters: [
    chapter("TEXT-01", "Repérer les informations explicites", [
      "Identifier une information précise dans un texte ou un dossier",
      "Retrouver une date, un lieu, un acteur, une quantité ou une condition",
      "Distinguer une information présente d'une information absente"
    ], 45, 5),
    chapter("TEXT-02", "Comprendre le vocabulaire et le contexte", [
      "Comprendre un terme à partir de son contexte",
      "Identifier les référents des pronoms et expressions",
      "Comprendre les connecteurs logiques et chronologiques"
    ], 45, 4, ["TEXT-01"]),
    chapter("TEXT-03", "Analyser et relier les informations", [
      "Mettre en relation plusieurs passages ou documents",
      "Repérer une cause, une conséquence, une condition ou une opposition",
      "Distinguer les faits, les explications et les exemples"
    ], 60, 5, ["TEXT-01", "TEXT-02"]),
    chapter("TEXT-04", "Interpréter sans extrapoler", [
      "Déduire uniquement ce que les informations permettent d'établir",
      "Repérer les formulations qui nuancent ou limitent une affirmation",
      "Écarter une réponse plausible mais non justifiée par le dossier"
    ], 60, 5, ["TEXT-03"]),
    chapter("TEXT-05", "Gérer un questionnaire sur dossier", [
      "Lire les consignes et les questions avant de sélectionner les informations utiles",
      "Revenir à la source pour vérifier une réponse",
      "Gérer le temps et contrôler les réponses"
    ], 45, 4, ["TEXT-01", "TEXT-03", "TEXT-04"])
  ]
});

const CLASSIC_CATALOG: TrackPedagogicalCatalog = {
  track: "external-classic",
  version: "2026-12-04.1",
  verifiedAt: "2026-12-04",
  sources: [DECREE, ORDER_MATHS],
  domains: [
    TEXT_DOMAIN("external-classic"),
    {
      id: "math-arithmetic",
      track: "external-classic",
      officialLabel: "Arithmétique",
      officialReference: "Arrêté du 30 novembre 2020, article 1, 1.",
      scope: "official-program",
      requiresExpertValidation: false,
      pedagogicalNote: "Découpage pédagogique interne des notions énumérées par le programme réglementaire.",
      sourceIds: [ORDER_MATHS.id],
      chapters: [
        chapter("MATH-01", "Nombres entiers et décimaux", [
          "Lire, écrire, comparer et ordonner des nombres entiers et décimaux",
          "Décomposer un nombre et utiliser les ordres de grandeur"
        ], 60, 4),
        chapter("MATH-02", "Opérations et priorités de calcul", [
          "Effectuer les quatre opérations",
          "Respecter les priorités opératoires",
          "Estimer et vérifier la cohérence d'un résultat"
        ], 75, 5, ["MATH-01"]),
        chapter("MATH-03", "Fractions et opérations", [
          "Lire et simplifier une fraction",
          "Comparer des fractions",
          "Effectuer des opérations simples sur les fractions"
        ], 90, 5, ["MATH-01", "MATH-02"]),
        chapter("MATH-04", "Règle de trois et proportionnalité", [
          "Reconnaître une situation de proportionnalité",
          "Résoudre un problème par règle de trois",
          "Utiliser un tableau de proportionnalité"
        ], 75, 5, ["MATH-02"]),
        chapter("MATH-05", "Partages proportionnels", [
          "Répartir une quantité selon des rapports donnés",
          "Calculer une part et vérifier la somme des parts"
        ], 60, 4, ["MATH-03", "MATH-04"])
      ]
    },
    {
      id: "math-geometry",
      track: "external-classic",
      officialLabel: "Géométrie",
      officialReference: "Arrêté du 30 novembre 2020, article 1, 2.",
      scope: "official-program",
      requiresExpertValidation: false,
      pedagogicalNote: "Découpage pédagogique interne des objets et mesures cités par le programme réglementaire.",
      sourceIds: [ORDER_MATHS.id],
      chapters: [
        chapter("MATH-06", "Lignes droites et perpendicularité", [
          "Reconnaître et représenter des droites et segments",
          "Identifier des droites perpendiculaires",
          "Utiliser les propriétés géométriques simples"
        ], 45, 3),
        chapter("MATH-07", "Polygones et cercle", [
          "Reconnaître les principaux polygones",
          "Identifier cercle, rayon, diamètre, corde et arc",
          "Repérer les secteurs et segments de cercle"
        ], 60, 4, ["MATH-06"]),
        chapter("MATH-08", "Longueurs et périmètres", [
          "Mesurer et calculer des longueurs",
          "Calculer le périmètre de figures usuelles",
          "Choisir une unité adaptée"
        ], 60, 4, ["MATH-06", "MATH-07"]),
        chapter("MATH-09", "Surfaces et aires", [
          "Calculer les aires des figures usuelles",
          "Décomposer une figure complexe en surfaces simples",
          "Exprimer un résultat dans une unité adaptée"
        ], 75, 5, ["MATH-07", "MATH-08"]),
        chapter("MATH-10", "Volumes des solides courants", [
          "Calculer les volumes d'un parallélépipède et d'un prisme",
          "Calculer les volumes d'un cylindre, d'un cône et d'une sphère",
          "Identifier les dimensions nécessaires et convertir les unités"
        ], 90, 5, ["MATH-08", "MATH-09"])
      ]
    },
    {
      id: "math-associated-notions",
      track: "external-classic",
      officialLabel: "Notions associées",
      officialReference: "Arrêté du 30 novembre 2020, article 1, 3.",
      scope: "official-program",
      requiresExpertValidation: false,
      pedagogicalNote: "Découpage pédagogique interne des notions associées citées par le programme réglementaire.",
      sourceIds: [ORDER_MATHS.id],
      chapters: [
        chapter("MATH-11", "Temps et unités de temps", [
          "Lire une durée et calculer un intervalle de temps",
          "Convertir heures, minutes et secondes",
          "Résoudre un problème comportant des horaires"
        ], 60, 4),
        chapter("MATH-12", "Conversions d'unités", [
          "Convertir les unités de longueur, de surface et de volume",
          "Choisir une unité cohérente avec la situation",
          "Éviter les erreurs liées aux changements d'échelle"
        ], 75, 5, ["MATH-08", "MATH-09", "MATH-10", "MATH-11"]),
        chapter("MATH-13", "Vitesse et vitesse moyenne", [
          "Utiliser les relations entre distance, durée et vitesse",
          "Calculer une vitesse moyenne",
          "Convertir les unités de vitesse"
        ], 75, 5, ["MATH-04", "MATH-11", "MATH-12"]),
        chapter("MATH-14", "Poids et densité", [
          "Distinguer les grandeurs et unités utilisées dans les problèmes",
          "Résoudre des problèmes simples de poids et de densité",
          "Contrôler la cohérence des unités et du résultat"
        ], 60, 4, ["MATH-04", "MATH-12"])
      ]
    }
  ]
};

const SPV_CATALOG: TrackPedagogicalCatalog = {
  track: "external-spv",
  version: "2026-12-04.1",
  verifiedAt: "2026-12-04",
  sources: [DECREE, ORDER_SPV],
  domains: [
    TEXT_DOMAIN("external-spv"),
    {
      id: "spv-fire",
      track: "external-spv",
      officialLabel: "Lutte contre les incendies",
      officialReference: "Arrêté du 30 novembre 2020, article 2, 1.",
      scope: "official-program",
      requiresExpertValidation: true,
      pedagogicalNote: "Le code INC est un regroupement éditorial interne et non un intitulé réglementaire supplémentaire.",
      sourceIds: [ORDER_SPV.id],
      chapters: [
        chapter("SPV-INC-01", "Matériels et engins de lutte contre les incendies", [
          "Identifier les grandes familles de matériels et leurs fonctions",
          "Connaître les usages généraux des engins et équipements"
        ], 60, 4, [], "INC"),
        chapter("SPV-INC-02", "Reconnaissance", [
          "Comprendre les objectifs généraux d'une reconnaissance",
          "Identifier les informations utiles et les risques à signaler"
        ], 60, 5, ["SPV-INC-01"], "INC"),
        chapter("SPV-INC-03", "Sauvetage", [
          "Connaître les objectifs généraux du sauvetage",
          "Identifier les priorités de protection des personnes et les limites de sécurité"
        ], 60, 5, ["SPV-INC-02"], "INC"),
        chapter("SPV-INC-04", "Besoins en eau et établissements de tuyaux", [
          "Comprendre les besoins en eau d'une opération incendie",
          "Identifier les éléments généraux d'un établissement de tuyaux"
        ], 75, 5, ["SPV-INC-01"], "INC"),
        chapter("SPV-INC-05", "Techniques d'attaque et d'extinction des feux", [
          "Connaître les principes généraux d'attaque et d'extinction",
          "Identifier les grandes familles de phénomènes et les risques associés"
        ], 90, 5, ["SPV-INC-02", "SPV-INC-04"], "INC"),
        chapter("SPV-INC-06", "Protection des biens, déblais et surveillance", [
          "Connaître les objectifs de protection des biens",
          "Comprendre les finalités des déblais et de la surveillance après extinction"
        ], 60, 4, ["SPV-INC-05"], "INC")
      ]
    },
    {
      id: "spv-sap",
      track: "external-spv",
      officialLabel: "Secours d'urgence aux personnes",
      officialReference: "Arrêté du 30 novembre 2020, article 2, 2.",
      scope: "official-program",
      requiresExpertValidation: true,
      pedagogicalNote: "Le code SAP est un regroupement éditorial interne. Les contenus opérationnels et médicaux devront être vérifiés sur les référentiels en vigueur et validés par un expert qualifié.",
      sourceIds: [ORDER_SPV.id],
      chapters: [
        chapter("SPV-SAP-01", "Matériel de secours d'urgence aux personnes", [
          "Identifier les principales familles de matériels de secours",
          "Associer les matériels à leurs fonctions générales"
        ], 60, 4, [], "SAP"),
        chapter("SPV-SAP-02", "Sécurité en opération de secours", [
          "Identifier les risques pour les intervenants, la victime et les tiers",
          "Comprendre les principes généraux de sécurisation d'une intervention"
        ], 60, 5, ["SPV-SAP-01"], "SAP"),
        chapter("SPV-SAP-03", "Hygiène et asepsie", [
          "Comprendre les objectifs d'hygiène et de prévention des contaminations",
          "Identifier les précautions générales et les situations à risque"
        ], 60, 5, ["SPV-SAP-01", "SPV-SAP-02"], "SAP"),
        chapter("SPV-SAP-04", "Détresses vitales", [
          "Reconnaître les grandes catégories de détresses vitales dans le cadre des référentiels enseignés",
          "Connaître les principes d'alerte et de prise en charge relevant du niveau équipier"
        ], 90, 5, ["SPV-SAP-02", "SPV-SAP-03"], "SAP"),
        chapter("SPV-SAP-05", "Bilans", [
          "Connaître les objectifs et la structure générale des bilans",
          "Identifier les informations à transmettre selon les référentiels en vigueur"
        ], 75, 5, ["SPV-SAP-02", "SPV-SAP-04"], "SAP"),
        chapter("SPV-SAP-06", "Malaises et maladies", [
          "Identifier les grandes familles de malaises et maladies",
          "Repérer les signes d'alerte à partir des référentiels validés"
        ], 75, 4, ["SPV-SAP-04", "SPV-SAP-05"], "SAP"),
        chapter("SPV-SAP-07", "Accidents de la peau", [
          "Identifier les principales atteintes de la peau",
          "Connaître les principes généraux de protection et d'alerte"
        ], 60, 4, ["SPV-SAP-04"], "SAP"),
        chapter("SPV-SAP-08", "Traumatismes des os et des articulations", [
          "Identifier les grandes catégories de traumatismes ostéo-articulaires",
          "Connaître les principes de protection et de transmission du bilan"
        ], 75, 4, ["SPV-SAP-04", "SPV-SAP-05"], "SAP"),
        chapter("SPV-SAP-09", "Relevages", [
          "Comprendre les objectifs et les principes généraux du relevage",
          "Identifier les enjeux de sécurité et de coordination"
        ], 60, 4, ["SPV-SAP-02", "SPV-SAP-08"], "SAP"),
        chapter("SPV-SAP-10", "Brancardages et transport", [
          "Connaître les objectifs généraux du brancardage et du transport",
          "Identifier les règles générales de sécurité et de coordination"
        ], 60, 4, ["SPV-SAP-09"], "SAP"),
        chapter("SPV-SAP-11", "Atteintes liées aux circonstances", [
          "Identifier les risques et atteintes associés aux circonstances de survenue",
          "Connaître les principes de protection, d'alerte et de transmission"
        ], 60, 4, ["SPV-SAP-02", "SPV-SAP-05"], "SAP"),
        chapter("SPV-SAP-12", "Affections spécifiques", [
          "Identifier les grandes familles d'affections spécifiques du programme",
          "Repérer les signes d'alerte selon les référentiels validés"
        ], 60, 3, ["SPV-SAP-04", "SPV-SAP-05"], "SAP"),
        chapter("SPV-SAP-13", "Souffrances psychiques et comportements inhabituels", [
          "Identifier les situations de souffrance psychique ou de comportement inhabituel",
          "Connaître les principes généraux de relation, de protection et d'alerte"
        ], 60, 4, ["SPV-SAP-02", "SPV-SAP-05"], "SAP"),
        chapter("SPV-SAP-14", "Situations avec de multiples victimes", [
          "Comprendre les enjeux généraux d'une situation impliquant plusieurs victimes",
          "Identifier les principes de transmission et d'organisation adaptés au niveau équipier"
        ], 75, 5, ["SPV-SAP-02", "SPV-SAP-04", "SPV-SAP-05"], "SAP"),
        chapter("SPV-SAP-15", "Secours sur accident de la route", [
          "Identifier les risques généraux d'un accident de la route",
          "Connaître les principes de protection, de bilan et de coordination"
        ], 75, 5, ["SPV-SAP-02", "SPV-SAP-05", "SPV-SAP-08"], "SAP")
      ]
    },
    {
      id: "spv-div",
      track: "external-spv",
      officialLabel: "Protection des personnes et des biens, opérations diverses",
      officialReference: "Arrêté du 30 novembre 2020, article 2, 3.",
      scope: "official-program",
      requiresExpertValidation: true,
      pedagogicalNote: "Le code DIV est un regroupement éditorial interne. Les gestes opérationnels ne seront pas enseignés sans source et validation adaptées.",
      sourceIds: [ORDER_SPV.id],
      chapters: [
        chapter("SPV-DIV-01", "Opérations d'épuisement", [
          "Identifier les contextes généraux d'une opération d'épuisement",
          "Connaître les grandes familles de matériels et les risques associés"
        ], 60, 4, [], "DIV"),
        chapter("SPV-DIV-02", "Risques animaliers : espèces, comportements et dangers", [
          "Identifier les grandes catégories d'animaux rencontrées en intervention",
          "Comprendre les comportements pouvant présenter un danger"
        ], 60, 4, [], "DIV"),
        chapter("SPV-DIV-03", "Risques animaliers : matériels et techniques adaptées", [
          "Connaître les familles de matériels adaptés",
          "Comprendre les principes de choix d'une réponse adaptée et sécurisée"
        ], 60, 4, ["SPV-DIV-02"], "DIV"),
        chapter("SPV-DIV-04", "Dégagement d'une personne d'une cabine d'ascenseur", [
          "Identifier les risques généraux liés à une personne bloquée dans un ascenseur",
          "Connaître les principes de sécurisation et de recours aux compétences adaptées"
        ], 60, 4, [], "DIV"),
        chapter("SPV-DIV-05", "Fuite de gaz", [
          "Identifier les risques généraux liés à une fuite de gaz",
          "Connaître les principes d'alerte, de protection et de mise en sécurité"
        ], 60, 5, [], "DIV"),
        chapter("SPV-DIV-06", "Autres interventions", [
          "Identifier la diversité des opérations diverses",
          "Raisonner à partir du contexte, des risques et des consignes opérationnelles"
        ], 60, 3, ["SPV-DIV-01"], "DIV")
      ]
    },
    {
      id: "spv-top",
      track: "external-spv",
      officialLabel: "Techniques opérationnelles",
      officialReference: "Arrêté du 30 novembre 2020, article 2, 4.",
      scope: "official-program",
      requiresExpertValidation: true,
      pedagogicalNote: "Le code TOP est un regroupement éditorial interne. Les références techniques et consignes de sécurité devront être contrôlées et validées par un expert.",
      sourceIds: [ORDER_SPV.id],
      chapters: [
        chapter("SPV-TOP-01", "Équipement de protection individuelle et ARI", [
          "Identifier les fonctions et limites générales des équipements de protection individuelle",
          "Connaître les composants et objectifs de l'appareil respiratoire isolant"
        ], 75, 5, [], "TOP"),
        chapter("SPV-TOP-02", "Lot de sauvetage et de protection contre les chutes", [
          "Identifier les composants et finalités générales du lot",
          "Comprendre les principes de sécurité et les limites d'emploi"
        ], 75, 5, ["SPV-TOP-01"], "TOP"),
        chapter("SPV-TOP-03", "Échelles", [
          "Identifier les familles d'échelles et leurs usages généraux",
          "Connaître les principes de sécurité associés"
        ], 60, 4, ["SPV-TOP-01"], "TOP"),
        chapter("SPV-TOP-04", "Éléments de construction", [
          "Reconnaître les principaux éléments d'un bâtiment",
          "Comprendre les notions générales de stabilité et de risques liés aux constructions"
        ], 60, 4, [], "TOP"),
        chapter("SPV-TOP-05", "Topographie", [
          "Lire les informations essentielles d'un plan ou d'une carte",
          "Se repérer et comprendre les notions topographiques de base"
        ], 60, 3, [], "TOP"),
        chapter("SPV-TOP-06", "Transmissions", [
          "Comprendre les objectifs et principes généraux des transmissions",
          "Identifier les règles de communication et de discipline radio applicables"
        ], 60, 4, [], "TOP"),
        chapter("SPV-TOP-07", "Techniques, manœuvres et matériels communs", [
          "Identifier les familles de techniques et matériels communs à plusieurs opérations",
          "Comprendre les objectifs et les précautions générales d'emploi"
        ], 75, 4, ["SPV-TOP-01", "SPV-TOP-03", "SPV-TOP-06"], "TOP"),
        chapter("SPV-TOP-08", "Règles de sécurité", [
          "Identifier les principes transversaux de sécurité opérationnelle",
          "Repérer les situations nécessitant arrêt, alerte ou réévaluation du risque"
        ], 60, 5, ["SPV-TOP-01", "SPV-TOP-02", "SPV-TOP-03", "SPV-TOP-07"], "TOP")
      ]
    },
    {
      id: "spv-admin",
      track: "external-spv",
      officialLabel: "Culture administrative",
      officialReference: "Arrêté du 30 novembre 2020, article 2, 5.",
      scope: "official-program",
      requiresExpertValidation: true,
      pedagogicalNote: "La culture administrative est une rubrique officielle unique, ici déclinée en trois chapitres correspondant aux trois thèmes énumérés par le texte.",
      sourceIds: [ORDER_SPV.id],
      chapters: [
        chapter("SPV-ADM-01", "Institutions politiques et administratives de la France", [
          "Identifier les principales institutions politiques et administratives",
          "Comprendre les grands niveaux et principes d'organisation de l'administration"
        ], 75, 4, [], "ADM"),
        chapter("SPV-ADM-02", "Services d'incendie et de secours", [
          "Comprendre l'organisation générale des services d'incendie et de secours",
          "Identifier les principaux acteurs et leurs missions institutionnelles"
        ], 75, 5, ["SPV-ADM-01"], "ADM"),
        chapter("SPV-ADM-03", "Bases du droit de la fonction publique", [
          "Connaître les grands principes et obligations du fonctionnaire",
          "Identifier les droits, devoirs et notions fondamentales du statut"
        ], 75, 4, ["SPV-ADM-01"], "ADM")
      ]
    }
  ]
};

const CATALOGS: Record<ExamTrack, TrackPedagogicalCatalog> = {
  "external-classic": CLASSIC_CATALOG,
  "external-spv": SPV_CATALOG
};

function cloneCatalog(catalog: TrackPedagogicalCatalog): TrackPedagogicalCatalog {
  return {
    ...catalog,
    sources: catalog.sources.map((source) => ({ ...source })),
    domains: catalog.domains.map((domain) => ({
      ...domain,
      sourceIds: [...domain.sourceIds],
      chapters: domain.chapters.map((item) => ({
        ...item,
        learningObjectives: [...item.learningObjectives],
        learningObjectiveIds: [...item.learningObjectiveIds],
        prerequisiteIds: [...item.prerequisiteIds]
      }))
    }))
  };
}

/** Returns the pedagogical catalogue for one external competition track. */
export function getTrackPedagogicalCatalog(track: ExamTrack): TrackPedagogicalCatalog {
  const catalog = CATALOGS[track];
  if (!catalog || catalog.track !== track) throw new Error("Unsupported exam track");
  return cloneCatalog(catalog);
}

/** Adapts the editorial catalogue to the deterministic programme generator. */
export function getProgramChapters(track: ExamTrack): ProgramChapter[] {
  return getTrackPedagogicalCatalog(track).domains.flatMap((domain) =>
    domain.chapters.map((item) => ({
      id: item.id,
      track,
      domain: domain.id,
      title: item.title,
      estimatedMinutes: item.estimatedMinutes,
      importance: item.importance,
      prerequisiteIds: [...item.prerequisiteIds]
    }))
  );
}

/** Checks structural integrity before a catalogue is consumed by the planner. */
export function assertTrackCatalogIntegrity(catalog: TrackPedagogicalCatalog): void {
  if (!catalog || (catalog.track !== "external-classic" && catalog.track !== "external-spv")) {
    throw new Error("Catalog has an unsupported exam track");
  }
  if (!catalog.version.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(catalog.verifiedAt)) {
    throw new Error("Catalog version and verification date are required");
  }
  const sourceIds = new Set<string>();
  for (const source of catalog.sources) {
    if (!source.id.trim() || sourceIds.has(source.id)) throw new Error("Catalog source IDs must be unique");
    sourceIds.add(source.id);
    if (!source.url.startsWith("https://www.legifrance.gouv.fr/")) {
      throw new Error(`Catalog source ${source.id} must use an official Légifrance URL`);
    }
  }
  const domainIds = new Set<string>();
  const chapterIds = new Set<string>();
  const allChapters = new Map<string, PedagogicalChapter>();
  for (const domain of catalog.domains) {
    if (domain.track !== catalog.track) throw new Error(`Domain ${domain.id} belongs to another track`);
    if (!domain.id.trim() || domainIds.has(domain.id)) throw new Error("Catalog domain IDs must be unique");
    domainIds.add(domain.id);
    if (typeof domain.requiresExpertValidation !== "boolean") {
      throw new Error(`Domain ${domain.id} must declare its expert validation requirement`);
    }
    if (!domain.officialLabel.trim() || !domain.officialReference.trim() || !domain.pedagogicalNote.trim()) {
      throw new Error(`Domain ${domain.id} is missing regulatory or pedagogical context`);
    }
    if (domain.sourceIds.length === 0 || domain.sourceIds.some((id) => !sourceIds.has(id))) {
      throw new Error(`Domain ${domain.id} references an unknown source`);
    }
    if (domain.scope === "exam-skill-derived" && !domain.pedagogicalNote.toLowerCase().includes("ne publie pas")) {
      throw new Error(`Derived domain ${domain.id} must explain that its chapters are pedagogical`);
    }
    for (const item of domain.chapters) {
      if (!item.id.trim() || chapterIds.has(item.id)) throw new Error("Catalog chapter IDs must be unique");
      chapterIds.add(item.id);
      allChapters.set(item.id, item);
      if (!item.title.trim() || item.learningObjectives.length === 0
        || item.learningObjectives.some((objective) => !objective.trim())
        || item.learningObjectiveIds.length !== item.learningObjectives.length) {
        throw new Error(`Chapter ${item.id} needs a title and matching learning objective IDs`);
      }
      const objectiveIds = new Set<string>();
      for (let index = 0; index < item.learningObjectiveIds.length; index += 1) {
        const objectiveId = item.learningObjectiveIds[index];
        const expectedId = `${item.id}-OBJ-${String(index + 1).padStart(2, "0")}`;
        if (objectiveId !== expectedId || objectiveIds.has(objectiveId)) {
          throw new Error(`Chapter ${item.id} has invalid or duplicate learning objective IDs`);
        }
        objectiveIds.add(objectiveId);
      }
      if (!Number.isInteger(item.estimatedMinutes) || item.estimatedMinutes < 20 || item.estimatedMinutes > 600) {
        throw new Error(`Chapter ${item.id} has an invalid estimated duration`);
      }
      if (![1, 2, 3, 4, 5].includes(item.importance)) {
        throw new Error(`Chapter ${item.id} has an invalid importance`);
      }
    }
  }
  for (const [id, item] of allChapters) {
    const prerequisites = new Set<string>();
    for (const prerequisiteId of item.prerequisiteIds) {
      if (!allChapters.has(prerequisiteId)) throw new Error(`Chapter ${id} references unknown prerequisite ${prerequisiteId}`);
      if (prerequisiteId === id || prerequisites.has(prerequisiteId)) {
        throw new Error(`Chapter ${id} has a duplicate or self prerequisite`);
      }
      prerequisites.add(prerequisiteId);
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new Error(`Catalog prerequisite cycle detected at chapter ${id}`);
    visiting.add(id);
    for (const prerequisiteId of allChapters.get(id)?.prerequisiteIds ?? []) visit(prerequisiteId);
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of allChapters.keys()) visit(id);
}
