import { describe, expect, it } from "vitest";
import { zipSelection } from "./zip-selection";

const active = (imageId: string) => ({ imageId, revoked: false });

describe("zipSelection", () => {
  it("keeps every active licence whose image is visible, in licence order", () => {
    const licences = [active("c"), active("a"), active("b")];
    expect(zipSelection(licences, new Set(["a", "b", "c"]))).toEqual(["c", "a", "b"]);
  });

  it("leaves out an image the client can no longer see", () => {
    const licences = [active("a"), active("b"), active("c")];
    expect(zipSelection(licences, new Set(["a", "c"]))).toEqual(["a", "c"]);
  });

  it("leaves out a revoked licence's image", () => {
    const licences = [active("a"), { imageId: "b", revoked: true }];
    expect(zipSelection(licences, new Set(["a", "b"]))).toEqual(["a"]);
  });

  it("lists an image licensed twice once", () => {
    expect(zipSelection([active("a"), active("a")], new Set(["a"]))).toEqual(["a"]);
  });

  it("orders an image licensed twice by its active licence, not its revoked one", () => {
    const licences = [{ imageId: "a", revoked: true }, active("b"), active("a")];
    expect(zipSelection(licences, new Set(["a", "b"]))).toEqual(["b", "a"]);
  });

  it("is empty when no image is visible", () => {
    expect(zipSelection([active("a"), active("b")], new Set())).toEqual([]);
  });
});
