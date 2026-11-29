import { describe, expect, it } from "vitest";
import { appFiles, firstGuard, inlineUseServer, requiredGuards, startsWithUseServer, valueExports } from "@/test/guard-source";

// Every Server Action guards itself (AD-5, Story 2.4). Read from the source, not from a hand-kept list:
// in every "use server" file under src/app (.ts and .tsx), each export must be a function whose first
// statement awaits the guard of its route group: requireStaff() under (staff), requireContact() under
// (client), any guard elsewhere. An export this test cannot read counts as unguarded. Only the public
// actions below are exempt.

// "<file relative to src/app>#<action>": why it has no guard.
const PUBLIC_ACTIONS: Record<string, string> = {
  "login/actions.ts#logIn": "the Login form: how a user gets a session",
  "_components/actions.ts#logOut": "ends only the caller's own session, for either role",
  "setup/[token]/actions.ts#setPasswordFromLink": "the setup link is the credential, like its page",
};

const files = appFiles(/\.tsx?$/);

const actions = files
  .filter(({ source }) => startsWithUseServer(source))
  .flatMap(({ relative, source }) =>
    valueExports(source).map((entry) => {
      const guard = firstGuard(entry.body);
      return { key: `${relative}#${entry.name}`, guarded: !!guard && requiredGuards(relative).includes(guard) };
    }),
  );

describe("Server Actions start with their route group's guard (AD-5, Story 2.4)", () => {
  it("finds the Server Actions of the app", () => {
    const keys = actions.map((action) => action.key);
    for (const known of ["(staff)/clients/actions.ts#createClientAction", "(staff)/upload/actions.ts#startUpload", "(client)/checkout/actions.ts#checkOutAction"]) {
      expect(keys).toContain(known);
    }
  });

  it("every export of a \"use server\" file awaits its group's guard first, except the public ones", () => {
    const unguarded = actions.filter((action) => !action.guarded && !(action.key in PUBLIC_ACTIONS)).map((action) => action.key);
    expect(unguarded).toEqual([]);
  });

  it("has \"use server\" only as the first statement of a file, never inside a function", () => {
    const inline = files.filter(({ source }) => inlineUseServer(source) > 0).map(({ relative }) => relative);
    expect(inline).toEqual([]);
  });

  it("lists only public actions that exist and give a reason", () => {
    const keys = actions.map((action) => action.key);
    for (const [key, reason] of Object.entries(PUBLIC_ACTIONS)) {
      expect(keys, key).toContain(key);
      expect(reason.length).toBeGreaterThan(10);
    }
  });
});
