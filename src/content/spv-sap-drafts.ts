import type { BankQuestion, QuestionSourceReference } from "../planning/question-bank";
import { getTrackPedagogicalCatalog } from "../planning/catalog";

const PSE_URL = "https://www.securite-civile.interieur.gouv.fr/sites/securitecivile/files/medias/documents/2026-07/References-techniques-nationales-PSE_juillet-2026.pdf";
const source = (code: string, page: number, title: string): QuestionSourceReference => ({
  id: "SRC-PSE-2026-" + code, type: "institutional",
  title: "Références techniques nationales — Premiers secours en équipe, juillet 2026",
  issuer: "Ministère de l’Intérieur / DGSCGC", reference: `${code}, p. ${page} — ${title}`,
  url: PSE_URL + "#page=" + page, verifiedAt: "2026-12-31",
  licenseNote: "Question et explication originales fondées sur la fiche officielle. Validation experte et pédagogique avant publication."
});

type Draft = readonly [objective: string, prompt: string, options: readonly [string,string,string,string], correct: 0|1|2|3, explanation: string, reference: QuestionSourceReference];
const drafts: Draft[] = [
  ["SPV-SAP-01-OBJ-01", "Quel dispositif électronique complète l'évaluation de la fonction respiratoire en mesurant la SpO₂ ?", ["Un tensiomètre", "Un oxymètre de pouls", "Un thermomètre", "Un glucomètre"], 1,
    "L'oxymètre mesure la saturation pulsée en oxygène. La pression artérielle, la température et la glycémie sont d'autres paramètres.", source("04FT08",84,"Mesure de la saturation pulsée en oxygène")],
  ["SPV-SAP-01-OBJ-02", "Dans le matériel de portage, à quoi servent principalement les sangles de fixation ?", ["À relever la température", "À protéger du froid", "À mesurer la pression artérielle", "À maintenir la victime sur le dispositif"], 3,
    "Les sangles préviennent le déplacement ou la chute de la victime pendant le transport sur le dispositif.", source("10FT04",349,"Préparation d’un dispositif de portage")],
  ["SPV-SAP-02-OBJ-01", "Sur un chantier de secours, des témoins traversent une zone où des objets risquent encore de tomber. Quel risque doit être pris en compte ?", ["Une aggravation des risques pour les tiers et les intervenants", "Uniquement le confort des témoins", "Un risque exclusivement infectieux", "Aucun risque si les témoins sont volontaires"], 0,
    "Le risque persistant concerne aussi bien les intervenants que les témoins et la victime. Il doit être repéré avant d'engager les secours.", source("02PR01",37,"Sécurité sur intervention")],
  ["SPV-SAP-02-OBJ-02", "Quel est le but d'une délimitation visible de la zone dangereuse ?", ["Remplacer l'évaluation des risques", "Permettre aux curieux d'approcher", "Éviter l'entrée non contrôlée des personnes exposées", "Indiquer simplement l'emplacement du véhicule"], 2,
    "La protection collective vise à éviter de nouvelles victimes, notamment par le contrôle de l'accès à la zone exposée.", source("02PR01",37,"Sécurité sur intervention")],
  ["SPV-SAP-03-OBJ-01", "Pourquoi prendre des précautions contre la transmission des agents infectieux même chez une victime qui paraît en bonne santé ?", ["Parce que tout matériel est obligatoirement contaminé", "Parce qu'une infection peut être présente sans signes visibles", "Parce que les agents infectieux ne se transmettent que par la peau", "Parce que les précautions ne sont utiles qu'en milieu hospitalier"], 1,
    "Une personne peut être porteuse d'un agent infectieux sans manifestation clinique. L'apparence ne suffit donc pas à écarter un risque.", source("03AC02",45,"Risque infectieux")],
  ["SPV-SAP-03-OBJ-02", "Quel équipement répond spécifiquement à un risque de projection de liquides biologiques vers le visage ?", ["Des sangles de brancard", "Une couverture de survie seule", "Des gants de manutention seuls", "Un masque associé à une protection oculaire adaptée"], 3,
    "La protection du visage complète les précautions standards lorsqu'il existe un risque de projection.", source("03PR02",47,"Précautions standards contre le risque infectieux")],
  ["SPV-SAP-04-OBJ-01", "Une victime présente une gêne ventilatoire sévère. Quelle fonction vitale est directement concernée ?", ["Respiratoire", "Digestive", "Reproductrice", "Musculo-squelettique"], 0,
    "Une altération de la ventilation et de l'oxygénation concerne la fonction respiratoire et peut menacer le pronostic vital.", source("05AC07",165,"Détresse respiratoire")],
  ["SPV-SAP-04-OBJ-02", "Lors du bilan, l'équipe identifie une détresse vitale nécessitant des moyens médicaux supplémentaires. Quelle transmission est attendue ?", ["Attendre la fin du transport pour la signaler", "Se limiter au nom de la victime", "Informer sans délai de la détresse constatée pour motiver le renfort", "Ne transmettre qu'une fois toutes les mesures disponibles"], 2,
    "L'identification d'une détresse vitale justifie une demande de renfort médical immédiate, en décrivant le problème constaté.", source("04PR06",72,"Transmission du bilan")],
  ["SPV-SAP-05-OBJ-01", "Pourquoi le bilan de secours suit-il une démarche structurée plutôt qu'une simple liste de mesures ?", ["Pour obtenir un diagnostic médical autonome", "Pour recueillir et hiérarchiser les informations, adapter les secours et suivre l'évolution", "Pour supprimer le besoin de surveillance", "Pour remplacer les transmissions entre équipes"], 1,
    "Le bilan recueille progressivement les éléments utiles à la sécurité, à l'évaluation et à la continuité de la prise en charge.", source("04AC01",65,"Généralités sur les bilans")],
  ["SPV-SAP-05-OBJ-02", "Quel compte rendu est le plus adapté à une transmission de bilan ?", ["Une liste de chiffres sans contexte", "Un récit limité aux hypothèses du secouriste", "Une description uniquement des antécédents", "Une synthèse structurée de la situation, de l'état constaté et des actions effectuées"], 3,
    "Le destinataire doit comprendre les faits, leur chronologie et les secours déjà mis en œuvre. Un compte rendu structuré facilite la décision.", source("04PR06",72,"Transmission du bilan")],
  ["SPV-SAP-06-OBJ-01", "Une personne suivie pour diabète présente un malaise lié à une glycémie trop basse. De quelle affection s'agit-il ?", ["Une hypoglycémie", "Une hypothermie", "Une hyperthermie", "Une brûlure"], 0,
    "L'hypoglycémie est liée à une diminution du glucose sanguin. L'évaluation du malaise doit rester fondée sur les constatations et les consignes médicales.", source("06AC06",195,"Malaise hypoglycémique chez le diabétique")],
  ["SPV-SAP-06-OBJ-02", "Quel changement soudain évoque notamment un accident vasculaire cérébral et mérite d'être immédiatement signalé ?", ["Une douleur musculaire stable après un entraînement ancien", "Un ongle cassé", "Une difficulté nouvelle à parler associée à une faiblesse d'un côté du corps", "Une soif habituelle après un repas salé"], 2,
    "Un trouble brutal de la parole ou une faiblesse latéralisée font partie des signes évocateurs d'AVC ; le bilan doit préciser leur apparition.", source("06AC03",187,"Accident vasculaire cérébral")],
  ["SPV-SAP-07-OBJ-01", "Une lésion de la peau causée par un liquide très chaud est principalement classée comme :", ["Une entorse", "Une brûlure thermique", "Une intoxication alimentaire", "Une fracture fermée"], 1,
    "Un agent chaud peut provoquer une brûlure thermique. Il ne faut pas la confondre avec une atteinte ostéo-articulaire.", source("07AC01",201,"Brûlures")],
  ["SPV-SAP-07-OBJ-02", "Pourquoi rechercher précisément la localisation, l'aspect et les circonstances d'une plaie ?", ["Pour éviter de relever le reste du bilan", "Pour établir systématiquement un diagnostic médical", "Pour choisir le matériel sans tenir compte de la victime", "Pour identifier sa gravité et les risques à signaler"], 3,
    "La gravité d'une plaie ne dépend pas seulement de ses dimensions : le mécanisme, le siège et l'aspect orientent l'évaluation.", source("07AC02",205,"Plaie")],
  ["SPV-SAP-08-OBJ-01", "Quelle différence fondamentale distingue une fracture d'une entorse ?", ["La fracture correspond à une atteinte osseuse, l'entorse à une atteinte ligamentaire", "L'entorse est toujours une plaie de la peau", "La fracture ne peut toucher que le crâne", "Les deux termes désignent exclusivement une atteinte musculaire"], 0,
    "Ces deux traumatismes se distinguent par les structures atteintes. Les seuls signes observés ne permettent pas toujours de les différencier avec certitude.", source("07AC07",223,"Traumatisme des membres")],
  ["SPV-SAP-08-OBJ-02", "En l'absence de danger immédiat, pourquoi limiter les mouvements d'un membre traumatisé pendant son évaluation ?", ["Pour accélérer le diagnostic par un test de force", "Pour supprimer la nécessité du bilan", "Pour limiter la douleur et le risque d’aggravation de la lésion", "Pour imposer une position identique à toutes les victimes"], 2,
    "Le référentiel prévoit de limiter les mouvements du membre atteint et de poursuivre le bilan. Une mobilisation inadaptée peut aggraver la lésion.", source("07PR07",225,"Traumatisme des membres")],
  ["SPV-SAP-09-OBJ-01", "Quelle est la définition du relevage dans une intervention de secours ?", ["Transporter le matériel depuis le véhicule", "Installer une victime sur un dispositif destiné à son déplacement", "Établir le bilan administratif du véhicule", "Mesurer la fréquence respiratoire"], 1,
    "Le relevage précède le déplacement d'une victime sur un dispositif de portage. Il se distingue du brancardage proprement dit.", source("10AC01",341,"Relevage et brancardage")],
  ["SPV-SAP-09-OBJ-02", "Lors d'un relevage en équipe, quel principe réduit le risque de faux mouvements et d'accident ?", ["Chaque équipier choisit seul son rythme", "Les équipiers se dispensent de communiquer", "La rapidité prime toujours sur la stabilité", "Une manœuvre préparée, coordonnée sous la conduite d'un chef"], 3,
    "La coordination collective et la stabilité des positions réduisent les risques pour la victime comme pour les intervenants.", source("10AC01",341,"Relevage et brancardage")],
  ["SPV-SAP-10-OBJ-01", "À quoi sert le brancardage d'une victime qui ne peut pas se déplacer par ses propres moyens ?", ["À permettre son déplacement vers un lieu de prise en charge ou d'évacuation", "À établir à lui seul un diagnostic", "À éviter toute surveillance pendant le trajet", "À mesurer sa capacité musculaire"], 0,
    "Le brancardage permet le déplacement sécurisé de la victime vers la poursuite de sa prise en charge.", source("10FT11",364,"Brancardage à quatre secouristes")],
  ["SPV-SAP-10-OBJ-02", "Quel danger justifie de vérifier l'arrimage de la victime avant un brancardage ?", ["Une erreur de température ambiante", "Une contamination systématique des sangles", "Une chute provoquée par les mouvements du dispositif", "Une perte de données du dossier administratif"], 2,
    "Les mouvements du dispositif peuvent entraîner une chute. L'arrimage est une mesure de sécurité du transport, adaptée à la victime et au matériel.", source("10FT10",363,"Arrimage de la victime")],
  ["SPV-SAP-11-OBJ-01", "Une détresse respiratoire est survenue après immersion ou submersion. Quel terme décrit cette circonstance ?", ["Une gelure", "Une noyade", "Une fracture", "Une entorse"], 1,
    "La noyade désigne une détresse respiratoire liée à l'immersion ou à la submersion, indépendamment de l'issue finale.", source("08AC02",271,"Noyade")],
  ["SPV-SAP-11-OBJ-02", "Une victime est encore potentiellement en contact avec un conducteur sous tension. Quel principe de sécurité est essentiel ?", ["La toucher si elle peut parler", "Se fier à l'absence de fumée", "Supposer que des gants ordinaires suffisent", "Ne pas s'approcher avant confirmation de la mise hors tension"], 3,
    "Le danger électrique peut persister et mettre les secouristes et les tiers en danger. La coupure doit être certaine, et confirmée par le service compétent lorsque nécessaire.", source("08PR01",270,"Accident électrique")],
  ["SPV-SAP-12-OBJ-01", "Quelle situation correspond le mieux à une hypothermie accidentelle ?", ["Une baisse involontaire de la température corporelle sous 35 °C", "Une fièvre isolée après effort", "Une élévation de la pression artérielle", "Une augmentation de la glycémie"], 0,
    "L'hypothermie est définie par une température corporelle inférieure à 35 °C et peut aussi survenir chez une victime traumatisée.", source("08AC06",294,"Hypothermie")],
  ["SPV-SAP-12-OBJ-02", "Après une exposition prolongée à la chaleur, quel signe associé à une température corporelle très élevée alerte particulièrement sur un possible coup de chaleur ?", ["Une faim isolée", "Un léger inconfort inchangé depuis plusieurs jours", "Une confusion ou un autre trouble neurologique récent", "Une petite écorchure ancienne"], 2,
    "Les troubles neurologiques associés à une hyperthermie importante sont des signes de gravité du coup de chaleur et nécessitent une prise en charge adaptée.", source("08AC05",289,"Affections liées à la chaleur")],
  ["SPV-SAP-13-OBJ-01", "Une agitation inhabituelle peut-elle avoir une cause somatique plutôt que psychiatrique ?", ["Non, jamais", "Oui, les causes possibles sont notamment physiques, psychologiques ou psychiatriques", "Oui, mais seulement chez l'enfant", "Non, elle s'explique nécessairement par un manque de volonté"], 1,
    "L'origine d'un comportement inhabituel ne peut être présumée. L'évaluation doit tenir compte de signes physiques et du contexte.", source("09AC01",324,"Les personnes en situation de crise")],
  ["SPV-SAP-13-OBJ-02", "Quel objectif guide l'abord d'une personne en situation de crise par une équipe de secours ?", ["La confrontation pour obtenir rapidement un aveu", "Le diagnostic psychiatrique autonome", "L'exclusion de toute information recueillie auprès de l'entourage", "La protection, le recueil d'informations et une approche relationnelle adaptée"], 3,
    "La protection de la personne, des tiers et des intervenants, ainsi que l'observation et la transmission, permettent une prise en charge adaptée sans jugement.", source("09PR01",328,"Prise en charge d'une personne en situation de crise")],
  ["SPV-SAP-14-OBJ-01", "Pourquoi une situation à nombreuses victimes peut-elle nécessiter une organisation différente d'une intervention habituelle ?", ["Parce que les besoins peuvent dépasser temporairement les moyens disponibles", "Parce qu'il n'est plus nécessaire de rendre compte", "Parce que seules les victimes à proximité sont concernées", "Parce que toute coordination est impossible"], 0,
    "L'afflux potentiel ou réel de victimes peut dépasser les capacités immédiates ; une organisation spécifique et des renforts deviennent nécessaires.", source("11AC01",373,"Situation à nombreuses victimes")],
  ["SPV-SAP-14-OBJ-02", "Quel est l'un des objectifs du repérage initial dans une situation à nombreuses victimes ?", ["Attribuer une note au comportement de chaque victime", "Remplacer l'examen médical définitif", "Identifier et localiser les victimes nécessitant une attention immédiate", "Ne compter que les victimes déjà évacuées"], 2,
    "Le repérage facilite la localisation et l'identification des besoins urgents dans l'attente de renforts. Il ne remplace pas l'évaluation médicale.", source("11FT01",375,"Repérage en cas de nombreuses victimes")],
  ["SPV-SAP-15-OBJ-01", "Sur un accident de circulation, quel danger persistant doit être recherché dès l'analyse de la scène ?", ["Uniquement les rayures des carrosseries", "Un risque de suraccident lié à la circulation restante", "Uniquement le bruit des moteurs arrêtés", "Aucun dès lors que le premier véhicule est immobilisé"], 1,
    "La circulation peut exposer victimes, équipiers et tiers à un nouveau choc. La sécurisation doit tenir compte de ce danger.", source("02PR02",40,"Sécurité sur intervention particulière")],
  ["SPV-SAP-15-OBJ-02", "Quel type d'information du premier regard est utile à transmettre lorsqu'un accident routier nécessite des renforts ?", ["Le seul modèle du véhicule", "Les seuls noms des témoins", "La couleur du véhicule de secours", "La nature de l'accident, les dangers, les victimes repérées et les moyens nécessaires"], 3,
    "Un premier bilan de situation aide à dimensionner les moyens et à organiser la sécurité et la prise en charge.", source("04PR01",66,"Premier regard")]
];

const catalog = getTrackPedagogicalCatalog("external-spv");
const domain = catalog.domains.find(d => d.id === "spv-sap")!;
export const spvSapDrafts: BankQuestion[] = drafts.map(([objective,prompt,options,correct,explanation,ref]) => {
  const chapter = domain.chapters.find(c=>c.learningObjectiveIds.includes(objective));
  if (!chapter) throw new Error("Unmapped SPV SAP objective: " + objective);
  return {
    id:"Q-DRAFT-" + objective, track:"external-spv", domainId:domain.id, chapterId:chapter.id,
    learningObjectiveId:objective, status:"draft", currentVersion:1, reviews:[],
    versions:[{version:1,prompt,options:options.map((text,i)=>({id:["A","B","C","D"][i],text})),
      correctOptionId:["A","B","C","D"][correct],explanation,difficulty:2,estimatedSeconds:60,sources:[ref]}]
  };
});
