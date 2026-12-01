import { Suspense } from "react";
import Workspace from "../../components/Workspace";
import { Catalog } from "../../components/Catalog";
import { researchProvider } from "../../lib/provider";
export default async function Page() {
  return (
    <Suspense
      fallback={<main className="workbody">Loading research workspace…</main>}
    >
      <Catalog snapshot={await researchProvider.getSnapshot()}>
        <Workspace />
      </Catalog>
    </Suspense>
  );
}
