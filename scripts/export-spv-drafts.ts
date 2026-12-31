import { spvAdministrationDrafts } from "../src/content/spv-administration-drafts";
import { spvSapDrafts } from "../src/content/spv-sap-drafts";
import { spvOperationalDrafts } from "../src/content/spv-operational-drafts";
import { buildDraftImport } from "../src/planning/draft-import";

// Stdout contains a parameterized query, not credentials. It never connects
// to Neon, never publishes, and never modifies a question already in the bank.
process.stdout.write(JSON.stringify(buildDraftImport([...spvAdministrationDrafts,...spvSapDrafts,...spvOperationalDrafts]))+"\n");
