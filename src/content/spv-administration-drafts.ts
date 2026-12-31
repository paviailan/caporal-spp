import type { BankQuestion, QuestionSourceReference } from "../planning/question-bank";
import { getTrackPedagogicalCatalog } from "../planning/catalog";

const source = (id: string, title: string, reference: string, url: string): QuestionSourceReference => ({
  id: "SRC-ADM-" + id, type: "official-regulatory", title, issuer: "Légifrance",
  reference, url, verifiedAt: "2026-12-31",
  licenseNote: "Question originale fondée sur le texte officiel ; validation éditoriale et experte requise."
});
const C20 = source("C20", "Constitution du 4 octobre 1958", "Article 20", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006527483/");
const C24 = source("C24", "Constitution du 4 octobre 1958", "Article 24", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000019241014/");
const C72 = source("C72", "Constitution du 4 octobre 1958", "Article 72", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000006527579/");
const SIS1 = source("SIS1", "Code général des collectivités territoriales", "Article L1424-1", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044374544");
const SIS2 = source("SIS2", "Code général des collectivités territoriales", "Article L1424-2", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044374325/");
const SIS4 = source("SIS4", "Code général des collectivités territoriales", "Article L1424-4", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044374557");
const FP1 = source("FP1", "Code général de la fonction publique", "Article L121-1", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044427913/");
const FP2 = source("FP2", "Code général de la fonction publique", "Article L121-2", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044427911");
const FP10 = source("FP10", "Code général de la fonction publique", "Article L121-10", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044427895");
const FP11 = source("FP11", "Code général de la fonction publique", "Article L111-1", "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000044427983/");
type Draft = readonly [objective: string, prompt: string, options: readonly [string, string, string, string], correct: 0|1|2|3, explanation: string, source: QuestionSourceReference];

const drafts: Draft[] = [
  ["SPV-ADM-01-OBJ-01", "Quelle institution adopte les lois dans le cadre du processus législatif ordinaire ?", ["Le préfet", "Le Parlement", "Le conseil municipal", "Le directeur du SDIS"], 1, "L'article 24 attribue la fonction législative au Parlement.", C24],
  ["SPV-ADM-01-OBJ-01", "Quelle institution fixe et mène la politique nationale selon la Constitution ?", ["Le conseil départemental", "Le Sénat seul", "Le Gouvernement", "Le maire"], 2, "Cette responsabilité revient au Gouvernement en vertu de l'article 20.", C20],
  ["SPV-ADM-01-OBJ-02", "Parmi ces institutions, laquelle est une collectivité territoriale ?", ["Un tribunal judiciaire", "Un ministère", "Une préfecture", "Une région"], 3, "La région relève des collectivités territoriales mentionnées par la Constitution.", C72],
  ["SPV-ADM-01-OBJ-02", "À qui la Constitution confie-t-elle notamment le contrôle administratif et le respect des lois dans les collectivités ?", ["Au représentant de l'État", "Au bureau d'une association", "Au directeur d'une entreprise", "Au conseil constitutionnel local"], 0, "L'article 72 prévoit le rôle du représentant de l'État pour le contrôle administratif territorial.", C72],
  ["SPV-ADM-02-OBJ-01", "Quelle est la nature juridique générale du service départemental d'incendie et de secours prévu à l'article L1424-1 ?", ["Une association de droit privé", "Un établissement public", "Un service commercial privé", "Une juridiction administrative"], 1, "Le CGCT prévoit un SDIS constitué comme établissement public. Certaines situations territoriales obéissent à des dispositions particulières.", SIS1],
  ["SPV-ADM-02-OBJ-01", "Quel document définit les modalités d'intervention des services locaux d'incendie et de secours dans le cadre du CGCT ?", ["Le règlement intérieur d'une association", "Le plan local d'urbanisme", "Le règlement opérationnel", "Le registre d'état civil"], 2, "Le règlement opérationnel fournit le cadre prévu par le CGCT pour les modalités d'intervention.", SIS1],
  ["SPV-ADM-02-OBJ-02", "En plus de la lutte contre les incendies, à quelle activité les SIS contribuent-ils avec d'autres professionnels ?", ["À la délivrance des permis de conduire", "À la gestion des élections", "Au contrôle fiscal", "À la prévention des risques naturels et technologiques"], 3, "L'article L1424-2 inclut le concours à la prévention des risques et aux secours parmi les missions des SIS.", SIS2],
  ["SPV-ADM-02-OBJ-02", "Qui arrête le règlement opérationnel prévu par l'article L1424-4, après avis du conseil d'administration du SIS ?", ["Le préfet", "Le président du jury du concours", "Le maire de la ville la plus peuplée uniquement", "Le chef de centre de chaque caserne"], 0, "Le préfet arrête ce règlement après consultation du conseil d'administration du service.", SIS4],
  ["SPV-ADM-03-OBJ-01", "Un agent public traite différemment deux usagers selon leur religion. Quel principe est directement méconnu ?", ["La liberté du commerce", "L'égalité de traitement des usagers", "Le droit de vote", "La libre administration des collectivités"], 1, "Le CGFP impose un traitement égal et neutre des personnes dans l'exercice des fonctions.", FP2],
  ["SPV-ADM-03-OBJ-01", "Quelle qualité attendue d'un agent public concerne le fait de ne pas favoriser un intérêt particulier dans ses décisions ?", ["La compétitivité commerciale", "La notoriété", "L'impartialité", "La créativité marketing"], 2, "L'impartialité appartient aux obligations générales de conduite des agents publics.", FP1],
  ["SPV-ADM-03-OBJ-02", "Quel énoncé décrit correctement la liberté d'opinion des agents publics ?", ["Elle est réservée aux agents contractuels", "Elle disparaît à l'entrée dans la fonction publique", "Elle dépend du grade détenu", "Elle leur est garantie par le CGFP"], 3, "Le CGFP garantit cette liberté. Son exercice reste à distinguer des obligations applicables pendant le service.", FP11],
  ["SPV-ADM-03-OBJ-02", "Quelle combinaison peut justifier l'exception à l'obligation hiérarchique prévue par l'article L121-10 ?", ["Un ordre manifestement illégal qui compromet gravement un intérêt public", "Un ordre simplement désagréable", "Un désaccord sur la méthode de travail", "Un ordre donné oralement"], 0, "L'exception exige conjointement une illégalité manifeste et un risque grave pour un intérêt public ; une préférence personnelle ne suffit pas.", FP10]
];

const catalogue = getTrackPedagogicalCatalog("external-spv");
export const spvAdministrationDrafts: BankQuestion[] = drafts.map(([objective, prompt, options, correct, explanation, ref], index) => {
  const domain = catalogue.domains.find(d => d.chapters.some(c => c.learningObjectiveIds.includes(objective)))!;
  const chapter = domain.chapters.find(c => c.learningObjectiveIds.includes(objective))!;
  return {
    id: "Q-DRAFT-SPV-ADMIN-" + String(index + 1).padStart(3, "0"), track: "external-spv", domainId: domain.id,
    chapterId: chapter.id, learningObjectiveId: objective, status: "draft", currentVersion: 1, reviews: [],
    versions: [{ version: 1, prompt, options: options.map((text, i) => ({ id: ["A","B","C","D"][i], text })),
      correctOptionId: ["A","B","C","D"][correct], explanation, difficulty: 2, estimatedSeconds: 60, sources: [ref] }]
  };
});
