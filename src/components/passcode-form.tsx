import { useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ErrorMessage } from "@/components/ui/error-message";
import { CONTROL_CLASS, Field } from "@/components/ui/field";
import { MAX_PASSCODE_LENGTH } from "@/constants/api";

type PasscodeFormProps = { error: string | null; onSubmit: (passcode: string) => Promise<void> };

export function PasscodeForm({ error, onSubmit }: PasscodeFormProps) {
  const [passcode, setPasscode] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    await onSubmit(passcode);
    setIsSubmitting(false);
  }

  return (
    <div className="mx-auto max-w-md">
      <Card title="Enter the passcode">
        <form className="space-y-4" onSubmit={handleSubmit}>
          <Field label="Passcode">
            <input
              className={CONTROL_CLASS}
              type="password"
              autoComplete="current-password"
              required
              maxLength={MAX_PASSCODE_LENGTH}
              value={passcode}
              onChange={(event) => setPasscode(event.target.value)}
            />
          </Field>
          {error && <ErrorMessage text={error} />}
          <Button type="submit" disabled={isSubmitting}>
            Continue
          </Button>
        </form>
      </Card>
    </div>
  );
}
