import type { BankQuestion } from "../planning/question-bank";

const originalSource = {
  id: "SRC-ORIGINAL-MATH-2026-12",
  type: "original-content" as const,
  title: "Questions originales — nombres entiers et décimaux",
  issuer: "Équipe éditoriale du projet Caporal SPP",
  reference: "Série pilote interne, chapitre MATH-01",
  verifiedAt: "2026-12-04",
  licenseNote: "Énoncés, propositions et explications rédigés pour le projet ; aucune question d'annale reproduite."
};

function makeQuestion(
  id: string,
  learningObjectiveId: string,
  prompt: string,
  options: [string, string, string, string],
  correctOptionId: "A" | "B" | "C" | "D",
  explanation: string,
  difficulty: 1 | 2 | 3 | 4,
  estimatedSeconds: number
): BankQuestion {
  return {
    id,
    track: "external-classic",
    domainId: "math-arithmetic",
    chapterId: "MATH-01",
    learningObjectiveId,
    status: "draft",
    currentVersion: 1,
    versions: [{
      version: 1,
      prompt,
      options: options.map((text, index) => ({ id: ["A", "B", "C", "D"][index], text })),
      correctOptionId,
      explanation,
      difficulty,
      estimatedSeconds,
      sources: [{ ...originalSource }]
    }],
    reviews: []
  };
}

/**
 * Six original pilot questions for MATH-01.
 * They remain drafts until source and pedagogical reviews are recorded.
 */
export const sampleClassicArithmeticQuestions: BankQuestion[] = [
  makeQuestion(
    "Q-CLASSIC-MATH01-001", "MATH-01-OBJ-01",
    "Quel nombre est le plus grand ?",
    ["0,7", "0,65", "0,69", "0,607"], "A",
    "On peut écrire 0,7 sous la forme 0,70. En comparant les centièmes, 70 centièmes est supérieur à 65, 69 et 60,7 centièmes. Le nombre le plus grand est donc 0,7.",
    1, 30
  ),
  makeQuestion(
    "Q-CLASSIC-MATH01-002", "MATH-01-OBJ-01",
    "Quel classement présente ces nombres dans l'ordre croissant : 3,08 ; 3,8 ; 3,18 ; 3,008 ?",
    [
      "3,008 ; 3,08 ; 3,18 ; 3,8",
      "3,8 ; 3,18 ; 3,08 ; 3,008",
      "3,008 ; 3,18 ; 3,08 ; 3,8",
      "3,08 ; 3,008 ; 3,8 ; 3,18"
    ], "A",
    "En alignant les chiffres après la virgule, on obtient 3,008 ; 3,080 ; 3,180 ; 3,800. L'ordre croissant est donc 3,008 ; 3,08 ; 3,18 ; 3,8.",
    2, 50
  ),
  makeQuestion(
    "Q-CLASSIC-MATH01-003", "MATH-01-OBJ-01",
    "Quelle écriture en chiffres correspond à « quatre mille deux cent cinq unités et sept centièmes » ?",
    ["4 205,7", "4 205,07", "4 250,07", "4 205,007"], "B",
    "Sept centièmes correspondent à 0,07. En ajoutant cette partie à 4 205 unités, on obtient 4 205,07. 0,7 représente sept dixièmes et 0,007 représente sept millièmes.",
    2, 45
  ),
  makeQuestion(
    "Q-CLASSIC-MATH01-004", "MATH-01-OBJ-01",
    "Quelle comparaison est correcte ?",
    ["0,408 > 0,48", "0,408 = 0,48", "0,408 < 0,48", "On ne peut pas comparer ces nombres"], "C",
    "On peut écrire 0,48 sous la forme 0,480. La comparaison devient 0,408 et 0,480 : 408 millièmes est inférieur à 480 millièmes.",
    2, 40
  ),
  makeQuestion(
    "Q-CLASSIC-MATH01-005", "MATH-01-OBJ-02",
    "Pour estimer 1 987 + 3 012 sans effectuer l'addition exacte, quel ordre de grandeur est le plus pertinent ?",
    ["Environ 500", "Environ 5 000", "Environ 50 000", "Environ 500 000"], "B",
    "1 987 est proche de 2 000 et 3 012 est proche de 3 000. Leur somme est donc proche de 5 000. L'estimation permet de contrôler rapidement la cohérence d'un calcul.",
    1, 35
  ),
  makeQuestion(
    "Q-CLASSIC-MATH01-006", "MATH-01-OBJ-02",
    "Quelle décomposition correspond au nombre 36 508 ?",
    [
      "30 000 + 600 + 50 + 8",
      "30 000 + 6 000 + 500 + 8",
      "3 000 + 6 000 + 500 + 8",
      "30 000 + 6 000 + 50 + 8"
    ], "B",
    "Dans 36 508, le chiffre 3 représente 30 000, le chiffre 6 représente 6 000, le chiffre 5 représente 500, le chiffre des dizaines est nul et le chiffre 8 représente 8 unités. La décomposition correcte est donc 30 000 + 6 000 + 500 + 8.",
    2, 40
  )
];
