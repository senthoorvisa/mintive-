import {
  openCatalog,
  repository,
  seedPatchCatalogs,
} from "../src/lib/repositories/catalog-db.ts";
const db = openCatalog();
try {
  console.log(seedPatchCatalogs(db));
  const store = repository(db);
  for (const org of ["Atlas", "Boreal"]) {
    store.bootstrapOrganizationDefaults(org);
    console.log(
      org,
      store.list(org, "vmcp").length,
      "vMCPs",
      store.list(org, "policy").length,
      "policies",
    );
  }
} finally {
  db.close();
}
