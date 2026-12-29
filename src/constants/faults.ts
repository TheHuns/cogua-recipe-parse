/** Failures that can be injected to show the pipeline recovering. All but `always_fail` happen once per run. */
export const FAULT_IDS = ["bad_json", "schema_drift", "provider_error", "bad_values", "always_fail"] as const;

export type FaultId = (typeof FAULT_IDS)[number];

/** The fault the demo shows when none is chosen. */
export const DEFAULT_DEMO_FAULT: FaultId = "schema_drift";

/** Marks everything a fault touched, in the CLI and the UI. */
export const INJECTED_LABEL = "[injected]";

export const FAULT_LABELS: Record<FaultId, string> = {
  bad_json: "Cut-off JSON",
  schema_drift: "Renamed field",
  provider_error: "Provider overloaded",
  bad_values: "Wrong amount",
  always_fail: "Wrong amount every time",
};
