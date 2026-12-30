import type { BankQuestion } from "../planning/question-bank";
import { getTrackPedagogicalCatalog } from "../planning/catalog";
import type { ExamTrack } from "../planning/types";

type Draft = readonly [objective: string, prompt: string, options: readonly [string, string, string, string], correct: 0 | 1 | 2 | 3, explanation: string];
const mathematics: Draft[] = [
  ["MATH-02-OBJ-01", "48 lots contiennent chacun 12 articles. Combien d'articles y a-t-il ?", ["480", "576", "600", "60"], 1, "48 × 12 = 48 × (10 + 2) = 480 + 96 = 576."],
  ["MATH-02-OBJ-02", "Quel est le résultat de 18 − 3 × 4 + 2 ?", ["62", "10", "50", "8"], 3, "La multiplication est prioritaire : 18 − 12 + 2 = 8."],
  ["MATH-02-OBJ-03", "Sans calculer au centime près, quel total est plausible pour 19,80 € × 6 ?", ["12 €", "60 €", "120 €", "600 €"], 2, "19,80 est voisin de 20 ; 20 × 6 = 120 €."],
  ["MATH-03-OBJ-01", "Quelle est la forme irréductible de 18/24 ?", ["9/12", "2/3", "3/4", "6/8"], 2, "Le plus grand diviseur commun est 6 : 18 ÷ 6 = 3 et 24 ÷ 6 = 4."],
  ["MATH-03-OBJ-02", "Quelle fraction est la plus grande ?", ["3/8", "5/8", "1/2", "1/4"], 1, "Avec un dénominateur commun de 8, les numérateurs sont 3, 5, 4 et 2."],
  ["MATH-03-OBJ-03", "Combien vaut 2/3 + 1/6 ?", ["3/9", "1/2", "3/6", "5/6"], 3, "2/3 = 4/6, donc 4/6 + 1/6 = 5/6."],
  ["MATH-04-OBJ-01", "Quel tarif est proportionnel au nombre de cahiers ?", ["1 pour 3 €, 2 pour 6 €, 4 pour 12 €", "1 pour 3 €, 2 pour 5 €, 4 pour 8 €", "1 pour 3 €, 2 pour 4 €, 4 pour 5 €", "1, 2 ou 4 pour 3 €"], 0, "Le rapport prix/quantité est constant et vaut 3 € par cahier."],
  ["MATH-04-OBJ-02", "5 mètres de ruban coûtent 12 €. Combien coûtent 8 mètres au même tarif ?", ["15 €", "19,20 €", "20,80 €", "24 €"], 1, "Le prix d'un mètre est 12 ÷ 5 = 2,40 €. Pour 8 mètres : 2,40 × 8 = 19,20 €."],
  ["MATH-04-OBJ-03", "Dans un tableau proportionnel, 4 correspond à 14 et 10 correspond à quelle valeur ?", ["20", "25", "40", "35"], 3, "Le coefficient de proportionnalité est 14 ÷ 4 = 3,5 ; 10 × 3,5 = 35."],
  ["MATH-05-OBJ-01", "On partage 240 € selon le ratio 1:3. Quelles sont les parts ?", ["80 € et 160 €", "40 € et 200 €", "60 € et 180 €", "120 € et 120 €"], 2, "Il y a quatre parts unitaires : 240 ÷ 4 = 60 €. La seconde reçoit 3 × 60 = 180 €."],
  ["MATH-05-OBJ-02", "On partage 150 objets selon le ratio 2:3:5. Quelle est la part du troisième groupe ?", ["50", "75", "60", "90"], 1, "Il y a dix unités de ratio, chacune vaut 15. Le troisième groupe reçoit 5 × 15 = 75."],
  ["MATH-06-OBJ-01", "Quel objet géométrique est limité par deux extrémités ?", ["Une droite", "Une demi-droite", "Un segment", "Un plan"], 2, "Un segment est la partie d'une droite comprise entre deux points, extrémités incluses."],
  ["MATH-06-OBJ-02", "Sous quel angle deux droites perpendiculaires se coupent-elles ?", ["45°", "60°", "120°", "90°"], 3, "Deux droites perpendiculaires forment des angles droits, de 90°."],
  ["MATH-06-OBJ-03", "Dans le plan, deux droites distinctes perpendiculaires à une même troisième droite sont…", ["Parallèles", "Toujours sécantes", "Confondues", "Courbes"], 0, "Elles ont la même direction et, puisqu'elles sont distinctes, ne se rencontrent pas."],
  ["MATH-07-OBJ-01", "Quel polygone possède exactement cinq côtés ?", ["Hexagone", "Pentagone", "Quadrilatère", "Octogone"], 1, "Le préfixe penta- désigne cinq ; le pentagone a cinq côtés."],
  ["MATH-07-OBJ-02", "Un cercle a un diamètre de 18 cm. Quel est son rayon ?", ["36 cm", "18 cm", "9 cm", "6 cm"], 2, "Le diamètre correspond à deux rayons : 18 ÷ 2 = 9 cm."],
  ["MATH-07-OBJ-03", "Quelle fraction du disque représente un secteur de 90° au centre ?", ["1/2", "1/3", "1/6", "1/4"], 3, "Un disque entier correspond à 360°. La fraction est 90/360 = 1/4."],
  ["MATH-08-OBJ-01", "Un segment de l'axe gradué relie les abscisses −3 cm et 8 cm. Quelle est sa longueur ?", ["5 cm", "11 cm", "8 cm", "−11 cm"], 1, "La distance entre deux points est la différence absolue de leurs abscisses : 8 − (−3) = 11 cm."],
  ["MATH-08-OBJ-02", "Quel est le périmètre d'un rectangle de 12 m sur 7 m ?", ["19 m", "84 m", "38 m", "42 m"], 2, "On additionne deux longueurs et deux largeurs : 2 × (12 + 7) = 38 m."],
  ["MATH-08-OBJ-03", "Quelle unité convient à la longueur d'une pièce d'habitation ?", ["m²", "L", "kg", "m"], 3, "Une longueur s'exprime avec une unité linéaire, par exemple le mètre."],
  ["MATH-09-OBJ-01", "Quelle est l'aire d'un triangle de base 10 cm et de hauteur correspondante 6 cm ?", ["30 cm²", "60 cm²", "16 cm²", "32 cm²"], 0, "L'aire du triangle est base × hauteur ÷ 2 = 10 × 6 ÷ 2 = 30 cm²."],
  ["MATH-09-OBJ-02", "On enlève un carré de 2 m de côté dans un rectangle de 8 m sur 5 m. Quelle aire reste-t-il ?", ["38 m²", "36 m²", "30 m²", "20 m²"], 1, "L'aire du rectangle est 40 m² et celle du carré 4 m². Il reste 40 − 4 = 36 m²."],
  ["MATH-09-OBJ-03", "Une pièce mesure 4 m sur 3 m. Dans quelle unité faut-il exprimer son aire ?", ["m", "m³", "m²", "km/h"], 2, "L'aire mesure une surface. Des longueurs exprimées en mètres donnent une aire en mètres carrés."],
  ["MATH-10-OBJ-01", "Quel est le volume d'un pavé droit de 2 m × 3 m × 4 m ?", ["9 m³", "12 m³", "18 m³", "24 m³"], 3, "Le volume est le produit des trois dimensions : 2 × 3 × 4 = 24 m³."],
  ["MATH-10-OBJ-02", "Un cylindre possède un rayon de 3 cm et une hauteur de 5 cm. Quel est son volume exact ?", ["45π cm³", "15π cm³", "30π cm³", "9π cm³"], 0, "V = π × r² × h = π × 9 × 5 = 45π cm³."],
  ["MATH-10-OBJ-03", "Pour calculer le volume d'un pavé droit, quelles dimensions faut-il connaître ?", ["Sa longueur seulement", "Longueur, largeur et hauteur dans la même unité", "Son périmètre seulement", "La diagonale d'une face seulement"], 1, "Le produit longueur × largeur × hauteur exige des dimensions exprimées dans une unité cohérente."],
  ["MATH-11-OBJ-01", "Une activité commence à 8 h 45 et finit à 10 h 20. Combien dure-t-elle ?", ["1 h 25", "2 h 15", "1 h 35", "1 h 45"], 2, "De 8 h 45 à 9 h : 15 min ; de 9 h à 10 h 20 : 80 min. Total 95 min = 1 h 35."],
  ["MATH-11-OBJ-02", "Combien de secondes représentent 2 h 15 min ?", ["135", "7 200", "8 100", "9 000"], 2, "2 h 15 = 135 minutes. 135 × 60 = 8 100 secondes."],
  ["MATH-11-OBJ-03", "Un rendez-vous est à 14 h 10. Il faut 55 minutes de trajet et arriver 10 minutes en avance. À quelle heure partir ?", ["13 h 05", "13 h 15", "13 h 25", "14 h 00"], 0, "Il faut arriver à 14 h 00, puis retirer 55 min : départ à 13 h 05."],
  ["MATH-12-OBJ-01", "Combien de cm² valent 2,5 m² ?", ["250", "2 500", "25 000", "250 000"], 2, "1 m² correspond à 100 cm × 100 cm = 10 000 cm². Donc 2,5 m² = 25 000 cm²."],
  ["MATH-12-OBJ-02", "Quelle unité est la plus adaptée à la contenance d'une bouteille d'eau ?", ["m²", "L", "kg/m³", "km"], 1, "Le litre est une unité de capacité adaptée à une bouteille."],
  ["MATH-12-OBJ-03", "Si l'on double chaque dimension d'un cube, par quel facteur son volume est-il multiplié ?", ["2", "4", "6", "8"], 3, "Les trois dimensions doublent : 2 × 2 × 2 = 8."],
  ["MATH-13-OBJ-01", "À vitesse constante de 12 km/h, quelle distance parcourt-on en 30 min ?", ["6 km", "12 km", "24 km", "360 km"], 0, "30 min = 0,5 h. Distance = vitesse × durée = 12 × 0,5 = 6 km."],
  ["MATH-13-OBJ-02", "On parcourt 20 km en 30 min, puis 10 km en 30 min. Quelle est la vitesse moyenne totale ?", ["15 km/h", "30 km/h", "40 km/h", "60 km/h"], 1, "La distance totale vaut 30 km et la durée totale 1 h. La vitesse moyenne est 30/1 = 30 km/h."],
  ["MATH-13-OBJ-03", "Convertis 72 km/h en m/s.", ["7,2 m/s", "12 m/s", "20 m/s", "25,92 m/s"], 2, "72 km/h = 72 000 m ÷ 3 600 s = 20 m/s."],
  ["MATH-14-OBJ-01", "Quelle unité correspond à une masse volumique ?", ["m³", "N", "kg", "kg/m³"], 3, "La masse volumique est le rapport masse/volume, donc s'exprime en kg/m³ dans le SI."],
  ["MATH-14-OBJ-02", "Un matériau a une masse volumique de 800 kg/m³. Quelle est la masse de 0,25 m³ de ce matériau ?", ["200 kg", "320 kg", "800 kg", "3 200 kg"], 0, "Masse = masse volumique × volume = 800 × 0,25 = 200 kg."],
  ["MATH-14-OBJ-03", "Un bloc de 5 kg occupe 0,002 m³. Quelle valeur est cohérente pour sa masse volumique ?", ["0,01 kg/m³", "2 500 kg/m³", "10 kg/m³", "100 kg/m³"], 1, "Masse volumique = masse ÷ volume = 5 ÷ 0,002 = 2 500 kg/m³."]
];

const passage = "Le centre municipal accueille les habitants le mardi de 9 h à 12 h. Depuis septembre, la réservation en ligne est proposée, mais elle reste facultative. Une permanence supplémentaire ouvre le jeudi uniquement pendant les vacances scolaires. Le rapport indique que 120 visites ont été enregistrées en octobre, contre 100 en septembre. Il ne précise pas les motifs des visites.";
const reading: Draft[] = [
  ["TEXT-01-OBJ-01", "Quel jour le centre accueille-t-il habituellement les habitants ?", ["Lundi", "Mardi", "Mercredi", "Vendredi"], 1, "Le premier énoncé indique explicitement le mardi."],
  ["TEXT-01-OBJ-02", "Combien de visites sont indiquées pour octobre ?", ["20", "100", "120", "220"], 2, "Le rapport donne le nombre de 120 visites pour octobre."],
  ["TEXT-01-OBJ-03", "Quelle information est absente du texte ?", ["Les horaires du mardi", "Le mois d'ouverture de la réservation en ligne", "Le nombre de visites d'octobre", "Les motifs des visites"], 3, "La dernière phrase précise que les motifs ne sont pas donnés."],
  ["TEXT-02-OBJ-01", "Dans ce contexte, que signifie « facultative » ?", ["Non obligatoire", "Interdite", "Payante", "Réservée au personnel"], 0, "La réservation est proposée, sans obligation de l'utiliser."],
  ["TEXT-02-OBJ-02", "À quoi renvoie « elle » dans « elle reste facultative » ?", ["La permanence", "La réservation en ligne", "La mairie", "La visite"], 1, "Le pronom elle reprend le groupe nominal féminin « la réservation en ligne »."],
  ["TEXT-02-OBJ-03", "Quel rôle joue le connecteur « mais » ?", ["Il introduit une cause", "Il exprime une succession", "Il marque une opposition ou nuance", "Il annonce une date"], 2, "Il nuance la proposition précédente : la réservation existe mais n'est pas obligatoire."],
  ["TEXT-03-OBJ-01", "Quelle combinaison décrit correctement les horaires ?", ["Mardi uniquement pendant les vacances", "Jeudi toutes les semaines", "Mardi et jeudi matin toute l'année", "Mardi habituel, jeudi supplémentaire pendant les vacances"], 3, "Les informations sur le mardi et le jeudi doivent être lues ensemble."],
  ["TEXT-03-OBJ-02", "À quelle condition la permanence du jeudi ouvre-t-elle ?", ["Pendant les vacances scolaires", "Quand 120 personnes se présentent", "Si tous réservent en ligne", "Après octobre uniquement"], 0, "Le texte pose la condition « uniquement pendant les vacances scolaires »."],
  ["TEXT-03-OBJ-03", "Quelle affirmation est une donnée chiffrée établie par le rapport ?", ["Le centre est apprécié de tous", "100 visites ont été enregistrées en septembre", "La permanence du jeudi est plus efficace", "Les réservations ont causé une hausse"], 1, "Le nombre de visites de septembre est explicitement donné ; les autres affirmations ne sont pas établies."],
  ["TEXT-04-OBJ-01", "Que peut-on déduire avec certitude des deux nombres de visites ?", ["Le centre a doublé sa fréquentation", "La réservation a causé la hausse", "Octobre compte 20 visites de plus que septembre", "20 personnes différentes sont venues"], 2, "120 − 100 = 20 visites supplémentaires. Le texte ne donne ni cause ni nombre de visiteurs distincts."],
  ["TEXT-04-OBJ-02", "Quel terme restreint explicitement l'ouverture du jeudi ?", ["Depuis", "Supplémentaire", "Contre", "Uniquement"], 3, "« Uniquement » limite l'ouverture aux vacances scolaires."],
  ["TEXT-04-OBJ-03", "Quelle hypothèse, même plausible, n'est pas justifiée par le dossier ?", ["Le système en ligne a augmenté le nombre de visites", "Le mardi est un jour d'accueil", "120 visites ont été recensées en octobre", "La réservation n'est pas obligatoire"], 0, "Aucun lien causal entre la réservation et la fréquentation n'est établi dans le texte."],
  ["TEXT-05-OBJ-01", "Pour répondre à une question demandant les conditions d'ouverture du jeudi, quelle information faut-il rechercher en priorité ?", ["Les chiffres de septembre", "La phrase relative à la permanence supplémentaire", "Le motif des visites", "Le nom du responsable"], 1, "La question cible la permanence du jeudi : sa phrase contient la condition demandée."],
  ["TEXT-05-OBJ-02", "Tu hésites sur le caractère obligatoire de la réservation. Que faut-il faire ?", ["Choisir selon ses habitudes", "Déduire que toute réservation est obligatoire", "Relire la phrase contenant « facultative »", "Utiliser les données de fréquentation"], 2, "Revenir à la phrase pertinente permet de vérifier précisément la réponse."],
  ["TEXT-05-OBJ-03", "En fin de questionnaire, quelle vérification est la plus pertinente ?", ["Changer toutes les réponses", "Ajouter des informations extérieures", "Ignorer les questions incertaines", "Relire les questions incertaines et confronter les réponses au texte"], 3, "Une relecture ciblée vérifie la justification dans le dossier, sans modifier arbitrairement les réponses."]
];

function toQuestion(track: ExamTrack, draft: Draft): BankQuestion {
  const [objective, prompt, options, correct, explanation] = draft;
  const domain = getTrackPedagogicalCatalog(track).domains.find(d => d.chapters.some(c => c.learningObjectiveIds.includes(objective)))!;
  const chapter = domain.chapters.find(c => c.learningObjectiveIds.includes(objective))!;
  return {
    id: `Q-DRAFT-${track === "external-classic" ? "CLASSIC" : "SPV"}-${objective}`, track,
    domainId: domain.id, chapterId: chapter.id, learningObjectiveId: objective, status: "draft", currentVersion: 1, reviews: [],
    versions: [{
      version: 1, prompt: objective.startsWith("TEXT") ? passage + "\n\n" + prompt : prompt,
      options: options.map((text, i) => ({ id: ["A", "B", "C", "D"][i], text })),
      correctOptionId: ["A", "B", "C", "D"][correct], explanation, difficulty: 2, estimatedSeconds: 60,
      sources: [{ id: "SRC-DRAFT-2026-12-30", type: "original-content", title: "Exercice original de préparation",
        issuer: "Projet Caporal SPP", reference: objective, verifiedAt: "2026-12-30",
        licenseNote: "Texte fictif et exercices originaux rédigés pour le projet ; relecture éditoriale requise avant publication." }]
    }]
  };
}
/** Brouillons uniquement : les deux voies disposent de leurs propres identifiants. */
export const classicQuestionDrafts = [...mathematics, ...reading].map(draft => toQuestion("external-classic", draft));
export const spvReadingQuestionDrafts = reading.map(draft => toQuestion("external-spv", draft));
