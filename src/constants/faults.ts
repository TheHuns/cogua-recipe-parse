/** Failures that can be injected to show the pipeline recovering. All but `always_fail` happen once per run. */
export const FAULT_IDS = ["bad_json", "schema_drift", "provider_error", "bad_values", "always_fail"] as const;

export type FaultId = (typeof FAULT_IDS)[number];

/** The fault the demo shows when none is chosen. */
export const DEFAULT_DEMO_FAULT: FaultId = "schema_drift";
