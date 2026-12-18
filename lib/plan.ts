// Keep existing local research features available while billing is disabled.
export function researchAccess(billing: boolean, plan: unknown) {
  const enabled = !billing || plan === "pro";
  return { valuationSync: enabled, deepSimulation: enabled };
}
