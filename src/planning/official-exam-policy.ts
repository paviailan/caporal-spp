import type { ExamTrack } from "./types";
import type { MockExamPolicy } from "./program";

export interface OfficialExamSource {
  id: string;
  title: string;
  url: string;
  reference: string;
  publishedAt: string;
  effectiveFrom: string;
  verifiedAt: string;
}

export interface OfficialExamPart {
  id: string;
  title: string;
  durationMinutes: number;
  sourceIds: string[];
}

export interface OfficialMockExamPolicyRecord {
  id: string;
  version: string;
  track: ExamTrack;
  verificationStatus: "verified" | "needs-review";
  verifiedAt: string;
  scopeNote: string;
  sources: OfficialExamSource[];
  parts: OfficialExamPart[];
}

const DECREE_SOURCE: OfficialExamSource = {
  id: "decree-2020-1474",
  title: "Décret n° 2020-1474 du 30 novembre 2020",
  url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580186",
  reference: "Article 2, 1° et 2° — nature et durée des épreuves d'admissibilité",
  publishedAt: "2020-12-01",
  effectiveFrom: "2021-05-17",
  verifiedAt: "2026-12-04"
};

const CLASSIC_PROGRAM_SOURCE: OfficialExamSource = {
  id: "order-2020-article-1",
  title: "Arrêté du 30 novembre 2020 relatif aux programmes des concours SPP",
  url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580333",
  reference: "Article 1 — programme du QCM de mathématiques",
  publishedAt: "2020-12-01",
  effectiveFrom: "2020-12-02",
  verifiedAt: "2026-12-04"
};

const SPV_PROGRAM_SOURCE: OfficialExamSource = {
  id: "order-2020-article-2",
  title: "Arrêté du 30 novembre 2020 relatif aux programmes des concours SPP",
  url: "https://www.legifrance.gouv.fr/loda/id/JORFTEXT000042580333",
  reference: "Article 2 — programme du QCM sur les activités et compétences de l'équipier SPV",
  publishedAt: "2020-12-01",
  effectiveFrom: "2020-12-02",
  verifiedAt: "2026-12-04"
};

const ORAL_EXAM_SOURCE: OfficialExamSource = {
  id: "decree-2020-1474-article-4",
  title: "Décret n° 2020-1474 du 30 novembre 2020",
  url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000042587422",
  reference: "Article 4 — entretien individuel du concours externe de caporal",
  publishedAt: "2020-12-01",
  effectiveFrom: "2020-12-02",
  verifiedAt: "2026-12-31"
};

export interface OfficialOralExamFormat {
  track: ExamTrack;
  durationMinutes: 15;
  presentationMaxMinutes: 5;
  coefficient: 4;
  source: OfficialExamSource;
  purpose: string;
  verifiedAt: string;
}

const COMMON_SCOPE_NOTE = "Référentiel réglementaire national vérifié le 04/12/2026. Avant chaque session, contrôler également l'arrêté d'ouverture et les consignes de l'autorité organisatrice : ils peuvent préciser les modalités pratiques. Cette politique ne couvre que les deux QCM écrits, pas les épreuves physiques ni l'entretien.";

const OFFICIAL_MOCK_EXAM_POLICIES: Record<ExamTrack, OfficialMockExamPolicyRecord> = {
  "external-classic": {
    id: "caporal-externe-classique",
    version: "2026-12-04.1",
    track: "external-classic",
    verificationStatus: "verified",
    verifiedAt: "2026-12-04",
    scopeNote: COMMON_SCOPE_NOTE,
    sources: [DECREE_SOURCE, CLASSIC_PROGRAM_SOURCE],
    parts: [
      {
        id: "text-document-qcm",
        title: "QCM à partir d'un texte ou dossier documentaire",
        durationMinutes: 60,
        sourceIds: ["decree-2020-1474"]
      },
      {
        id: "maths-qcm",
        title: "QCM de mathématiques",
        durationMinutes: 60,
        sourceIds: ["decree-2020-1474", "order-2020-article-1"]
      }
    ]
  },
  "external-spv": {
    id: "caporal-externe-spv",
    version: "2026-12-04.1",
    track: "external-spv",
    verificationStatus: "verified",
    verifiedAt: "2026-12-04",
    scopeNote: COMMON_SCOPE_NOTE,
    sources: [DECREE_SOURCE, SPV_PROGRAM_SOURCE],
    parts: [
      {
        id: "text-document-qcm",
        title: "QCM à partir d'un texte ou dossier documentaire",
        durationMinutes: 60,
        sourceIds: ["decree-2020-1474"]
      },
      {
        id: "spv-competencies-qcm",
        title: "QCM sur les activités et compétences de l'équipier SPV",
        durationMinutes: 60,
        sourceIds: ["decree-2020-1474", "order-2020-article-2"]
      }
    ]
  }
};

/**
 * Official interview format for the external caporal competition, shared by both tracks.
 * Practice themes remain pedagogical choices and are not presented as regulatory headings.
 */
export function getOfficialOralExamFormat(track: ExamTrack): OfficialOralExamFormat {
  if (track !== "external-classic" && track !== "external-spv") {
    throw new Error("No official oral exam format exists for this track");
  }
  return {
    track,
    durationMinutes: 15,
    presentationMaxMinutes: 5,
    coefficient: 4,
    source: { ...ORAL_EXAM_SOURCE },
    purpose: "Apprécier la personnalité, la motivation, les capacités à exercer les emplois de caporal et les connaissances de l'environnement professionnel.",
    verifiedAt: "2026-12-31"
  };
}

/**
 * Returns a detached copy so callers cannot mutate the shared verified catalogue.
 */
export function getOfficialMockExamPolicyRecord(track: ExamTrack): OfficialMockExamPolicyRecord {
  const record = OFFICIAL_MOCK_EXAM_POLICIES[track];
  if (!record || record.track !== track) throw new Error("No official mock exam policy exists for this track");
  return {
    ...record,
    sources: record.sources.map((source) => ({ ...source })),
    parts: record.parts.map((part) => ({ ...part, sourceIds: [...part.sourceIds] }))
  };
}

/**
 * Returns the currently verified national written-exam policy and adapts it to
 * the scheduling engine. Session-specific organizer instructions must still be
 * checked before the policy is used for a real candidate's exam date.
 */
export function createOfficialMockExamPolicy(
  track: ExamTrack,
  schedule: { firstWeekNumber: number; cadenceWeeks: number }
): { record: OfficialMockExamPolicyRecord; policy: MockExamPolicy } {
  const record = getOfficialMockExamPolicyRecord(track);
  if (record.verificationStatus !== "verified") throw new Error("Official mock exam policy requires re-verification");
  if (!Number.isInteger(schedule.firstWeekNumber) || schedule.firstWeekNumber < 1) {
    throw new Error("firstWeekNumber must be a positive integer");
  }
  if (!Number.isInteger(schedule.cadenceWeeks) || schedule.cadenceWeeks < 1) {
    throw new Error("cadenceWeeks must be a positive integer");
  }
  const sourceIds = new Set(record.sources.map((source) => source.id));
  for (const part of record.parts) {
    if (part.sourceIds.length === 0 || part.sourceIds.some((sourceId) => !sourceIds.has(sourceId))) {
      throw new Error(`Mock exam part ${part.id} has an unverified source reference`);
    }
  }

  return {
    record,
    policy: {
      track,
      firstWeekNumber: schedule.firstWeekNumber,
      cadenceWeeks: schedule.cadenceWeeks,
      parts: record.parts.map(({ id, title, durationMinutes }) => ({ id, title, durationMinutes }))
    }
  };
}
