import { describe, expect, it } from "vitest";
import { addKeyword, changesDrafts, DEFAULT_SETTINGS, needsConfirm, toBatchSettings, type BatchSettingsValue } from "./batch-settings-value";

const fjordkaffe = { id: "11111111-1111-4111-8111-111111111111", name: "Fjordkaffe AS" };

function value(changes: Partial<BatchSettingsValue> = {}): BatchSettingsValue {
  return { ...DEFAULT_SETTINGS, ...changes };
}

describe("toBatchSettings", () => {
  it("sends the client ids only for Restricted", () => {
    expect(toBatchSettings(value({ visibility: "restricted", clients: [fjordkaffe] })).clientIds).toEqual([fjordkaffe.id]);
    expect(toBatchSettings(value({ visibility: "public", clients: [fjordkaffe] })).clientIds).toEqual([]);
  });
});

describe("changesDrafts", () => {
  it("is true for a changed visibility, client list, price or keyword list", () => {
    const saved = value({ visibility: "restricted", clients: [fjordkaffe], keywords: ["x"] });
    expect(changesDrafts(saved, { ...saved, visibility: "public" })).toBe(true);
    expect(changesDrafts(saved, { ...saved, clients: [] })).toBe(true);
    expect(changesDrafts(saved, { ...saved, priceTier: "paid" })).toBe(true);
    expect(changesDrafts(saved, { ...saved, keywords: ["y"] })).toBe(true);
  });

  it("is false for AI and place names only, and for keywords in another order", () => {
    const saved = value({ keywords: ["Autumn", "fjordkaffe"] });
    expect(changesDrafts(saved, { ...saved, aiEnabled: false, placeNamesToAi: false })).toBe(false);
    expect(changesDrafts(saved, { ...saved, keywords: ["fjordkaffe", "Autumn"] })).toBe(false);
  });

  it("is true for a keyword whose letter case changed", () => {
    const saved = value({ keywords: ["autumn"] });
    expect(changesDrafts(saved, { ...saved, keywords: ["Autumn"] })).toBe(true);
  });
});

describe("addKeyword", () => {
  it("strips control characters and trims, refuses a blank keyword, and ignores a duplicate in any letter case", () => {
    expect(addKeyword(["autumn"], " Fjord\u0007kaffe ")).toEqual(["autumn", "Fjordkaffe"]);
    expect(addKeyword(["autumn"], " \u0007 ")).toBeNull();
    const keywords = ["autumn"];
    expect(addKeyword(keywords, "AUTUMN")).toBe(keywords);
  });
});

describe("needsConfirm", () => {
  it("asks only when the batch has drafts and the save changes what they have", () => {
    const paid = value({ priceTier: "paid" });
    expect(needsConfirm(2, DEFAULT_SETTINGS, paid)).toBe(true);
    // Edit with no drafts: saved for later files, no dialog.
    expect(needsConfirm(0, DEFAULT_SETTINGS, paid)).toBe(false);
    expect(needsConfirm(2, DEFAULT_SETTINGS, value({ aiEnabled: false }))).toBe(false);
  });
});
