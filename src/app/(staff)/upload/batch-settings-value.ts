import type { BatchSettings } from "@/modules/images";
import { stripControlCharacters } from "@/modules/shared/text";

type Client = { id: string; name: string };

// The batch settings form's value: the settings with the chosen clients' names, for the chips (Story 3.7).
export type BatchSettingsValue = Omit<BatchSettings, "clientIds"> & { clients: Client[] };

// The defaults of a new batch (FR-9): internal only, free, AI on, place names on, no keywords.
export const DEFAULT_SETTINGS: BatchSettingsValue = {
  visibility: "internal",
  priceTier: "free",
  clients: [],
  aiEnabled: true,
  placeNamesToAi: true,
  keywords: [],
};

export function toBatchSettings({ clients, ...value }: BatchSettingsValue): BatchSettings {
  return { ...value, clientIds: value.visibility === "restricted" ? clients.map((client) => client.id) : [] };
}

// Order is ignored; letter case counts, so "autumn" → "Autumn" is a change the drafts must get.
function sameList(a: string[], b: string[]): boolean {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
}

// A keyword typed in the form, by the module's keyword rule (control characters stripped, then trimmed):
// null when it is blank, so the add is refused; the list unchanged when it is already there in any letter
// case; else the list with it added.
export function addKeyword(keywords: string[], typed: string): string[] | null {
  const keyword = stripControlCharacters(typed);
  if (keyword === "") return null;
  if (keywords.some((k) => k.toLowerCase() === keyword.toLowerCase())) return keywords;
  return [...keywords, keyword];
}

// Whether a save overwrites what the batch's drafts have: visibility, clients, price or keywords.
export function changesDrafts(saved: BatchSettingsValue, value: BatchSettingsValue): boolean {
  const before = toBatchSettings(saved);
  const after = toBatchSettings(value);
  return (
    before.visibility !== after.visibility ||
    before.priceTier !== after.priceTier ||
    !sameList(before.clientIds, after.clientIds) ||
    !sameList(before.keywords, after.keywords)
  );
}

// Save asks first only when it would overwrite drafts (UX-DR-46); otherwise it stores the settings for
// files added later, with no dialog.
export function needsConfirm(draftCount: number, saved: BatchSettingsValue, value: BatchSettingsValue): boolean {
  return draftCount > 0 && changesDrafts(saved, value);
}
