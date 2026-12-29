import { useState, type FormEvent } from "react";

import type { NewRunInput } from "@/client/api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CONTROL_CLASS, Field } from "@/components/ui/field";
import { SelectField } from "@/components/ui/select-field";
import { MAX_LABEL_LENGTH, MAX_RECIPE_LENGTH } from "@/constants/api";
import { FAULT_IDS, FAULT_LABELS } from "@/constants/faults";
import { DEFAULT_MODEL, MODEL_IDS, MODELS, type ModelId } from "@/constants/models";
import { SAMPLE_RECIPES } from "@/constants/recipes";

const CUSTOM_RECIPE = "custom";
const NO_FAULT = "none";
const CUSTOM_TEXT_ROWS = 6;

type SampleId = keyof typeof SAMPLE_RECIPES;
type RecipeChoice = SampleId | typeof CUSTOM_RECIPE;
type FaultChoice = (typeof FAULT_IDS)[number] | typeof NO_FAULT;

const SAMPLE_IDS = Object.keys(SAMPLE_RECIPES) as SampleId[];

const RECIPE_OPTIONS: { value: RecipeChoice; label: string }[] = [
  ...SAMPLE_IDS.map((id) => ({ value: id, label: SAMPLE_RECIPES[id].label })),
  { value: CUSTOM_RECIPE, label: "Paste your own" },
];
const MODEL_OPTIONS = MODEL_IDS.map((id) => ({ value: id, label: MODELS[id].label }));
const FAULT_OPTIONS: { value: FaultChoice; label: string }[] = [
  { value: NO_FAULT, label: "None" },
  ...FAULT_IDS.map((id) => ({ value: id, label: FAULT_LABELS[id] })),
];

type RunFormProps = { isRunning: boolean; onStart: (inputs: NewRunInput[]) => void };

export function RunForm({ isRunning, onStart }: RunFormProps) {
  const [choice, setChoice] = useState<RecipeChoice>("chili");
  const [customLabel, setCustomLabel] = useState("");
  const [customText, setCustomText] = useState("");
  const [model, setModel] = useState<ModelId>(DEFAULT_MODEL);
  const [faultChoice, setFaultChoice] = useState<FaultChoice>(NO_FAULT);

  const fault = faultChoice === NO_FAULT ? undefined : faultChoice;
  const recipe = choice === CUSTOM_RECIPE ? { label: customLabel, text: customText } : SAMPLE_RECIPES[choice];

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onStart([{ ...recipe, model, fault }]);
  }

  const runAll = () => onStart(SAMPLE_IDS.map((id) => ({ ...SAMPLE_RECIPES[id], model, fault })));

  return (
    <Card title="Read a recipe">
      <form className="space-y-4" onSubmit={handleSubmit}>
        <SelectField label="Recipe" value={choice} options={RECIPE_OPTIONS} onChange={setChoice} />
        {choice === CUSTOM_RECIPE ? (
          <>
            <Field label="Name">
              <input
                className={CONTROL_CLASS}
                required
                maxLength={MAX_LABEL_LENGTH}
                value={customLabel}
                onChange={(event) => setCustomLabel(event.target.value)}
              />
            </Field>
            <Field label="Recipe text">
              <textarea
                className={CONTROL_CLASS}
                required
                rows={CUSTOM_TEXT_ROWS}
                maxLength={MAX_RECIPE_LENGTH}
                value={customText}
                onChange={(event) => setCustomText(event.target.value)}
              />
            </Field>
          </>
        ) : (
          <p className="text-sm text-muted">{recipe.text}</p>
        )}
        <SelectField label="Model" value={model} options={MODEL_OPTIONS} onChange={setModel} />
        <SelectField label="Break it on purpose" value={faultChoice} options={FAULT_OPTIONS} onChange={setFaultChoice} />
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={isRunning}>
            Run recipe
          </Button>
          <Button variant="outline" disabled={isRunning} onClick={runAll}>
            Run all {SAMPLE_IDS.length}
          </Button>
        </div>
      </form>
    </Card>
  );
}
