"use server";

import { revalidatePath } from "next/cache";
import { AI_SETTINGS_ERROR_FIELDS, removeAiKey, saveAiSettings, type AiSettingsField } from "@/modules/ai";
import { requireStaff } from "@/modules/auth";
import { saveLicenceSettings, validateLicenceSettings, type LicenceSettingsField } from "@/modules/licences";
import { Validation, toFormState, type FormState } from "@/modules/shared/errors";

// What the AI settings form gets back: what was saved, or each refused field's inline error. Never the key:
// the page shows its last 4 characters from the settings view after the revalidate.
export type AiSettingsFormState = FormState & {
  saved?: "settings" | "key" | "keyRemoved";
  fieldErrors?: Partial<Record<AiSettingsField, string>>;
};

function stateOf(error: unknown): AiSettingsFormState {
  if (error instanceof Validation) {
    const field = AI_SETTINGS_ERROR_FIELDS[error.messageKey];
    if (field) return { fieldErrors: { [field]: error.messageKey } };
  }
  return toFormState(error);
}

// Settings → AI (FR-39): provider, model and effort, and a key when one is entered. An empty key keeps the
// saved one. The ai module checks the values and encrypts the key.
export async function saveAiSettingsAction(_previous: AiSettingsFormState, formData: FormData): Promise<AiSettingsFormState> {
  const actor = await requireStaff();
  const text = (name: string) => String(formData.get(name) ?? "");
  try {
    const { keySaved } = await saveAiSettings(actor, {
      provider: text("provider"),
      model: text("model"),
      effort: text("effort"),
      apiKey: text("apiKey"),
    });
    revalidatePath("/settings");
    return { saved: keySaved ? "key" : "settings" };
  } catch (error) {
    return stateOf(error);
  }
}

// "Remove saved key": the environment key applies again.
export async function removeAiKeyAction(): Promise<AiSettingsFormState> {
  const actor = await requireStaff();
  try {
    await removeAiKey(actor);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/settings");
  return { saved: "keyRemoved" };
}

// What the licence settings form gets back: saved, or each refused field's inline error.
export type LicenceSettingsFormState = FormState & {
  saved?: boolean;
  fieldErrors?: Partial<Record<LicenceSettingsField, string>>;
};

// Settings → Licence (FR-40): the price and the text. Both fields are checked first, so a price and a text
// that are both refused show both errors, and nothing is saved. A save that changes nothing still answers saved.
export async function saveLicenceSettingsAction(_previous: LicenceSettingsFormState, formData: FormData): Promise<LicenceSettingsFormState> {
  const actor = await requireStaff();
  const input = { price: String(formData.get("price") ?? ""), text: String(formData.get("text") ?? "") };
  const checked = validateLicenceSettings(input);
  if (!checked.ok) return { fieldErrors: checked.fieldErrors };
  try {
    await saveLicenceSettings(actor, input);
  } catch (error) {
    return toFormState(error);
  }
  revalidatePath("/settings");
  return { saved: true };
}
