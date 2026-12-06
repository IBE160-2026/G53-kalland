import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { beforeAll, describe, expect, it } from "vitest";
import { getDb, type Tx } from "@/db/client";
import { fixtureUsers } from "@/db/seed/fixture";
import * as access from "@/modules/access";
import * as activity from "@/modules/activity";
import * as ai from "@/modules/ai";
import * as accounts from "@/modules/accounts";
import * as auth from "@/modules/auth";
import * as downloads from "@/modules/downloads";
import type { Actor } from "@/modules/auth";
import * as images from "@/modules/images";
import * as licences from "@/modules/licences";
import { Forbidden } from "@/modules/shared/errors";
import { loginAs } from "@/test/login-as";

// The guard test at the module seam (AD-5, AD-7, Story 2.4). Every function exported from a module's
// index.ts is in exactly one list below, so a new export fails this test by name until it is classified.
// Staff-only functions are called with a contact Actor and must throw Forbidden; contact-only ones with a
// staff Actor. Calls that take a transaction run in one that is rolled back; the others get ids that
// match no row, so nothing is written even if an assertion were missing.

const MODULES_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.join(MODULES_DIR, "..", "app");

type Call = (tx: Tx, actor: Actor) => Promise<unknown>;
type Lists = Record<string, Record<string, Call>>;

const none = () => crypto.randomUUID();
const clientInput = { name: "Role Test AS", orgNumber: "", billingEmail: "billing@role.example", accountManagerId: none(), staffNotes: "" };
const contactInput = { name: "Role Test", email: "role@role.example", phone: "" };
const emptyBody: AsyncIterable<Uint8Array> = (async function* () {})();
const ROLE_TEST_SETTINGS = { visibility: "internal", priceTier: "free", clientIds: [], aiEnabled: true, placeNamesToAi: true, keywords: [] } as const;

let nordlysId: string;
let emilId: string;
let idaId: string;

// Called with a contact Actor: each must throw Forbidden.
const STAFF_ONLY: Lists = {
  access: {
    listVisibleImagesForStaff: (_tx, actor) => access.listVisibleImagesForStaff(actor, nordlysId),
  },
  accounts: {
    createClientAsStaff: (tx, actor) => accounts.createClientAsStaff(tx, actor, clientInput, none()),
    updateClient: (tx, actor) => accounts.updateClient(tx, actor, nordlysId, clientInput),
    setClientStatus: (tx, actor) => accounts.setClientStatus(tx, actor, nordlysId, "inactive"),
    listClientsForStaff: (_tx, actor) => accounts.listClientsForStaff(actor),
    getClientDetails: (_tx, actor) => accounts.getClientDetails(actor, nordlysId),
    createContact: (tx, actor) => accounts.createContact(tx, actor, nordlysId, contactInput),
    updateContact: (tx, actor) => accounts.updateContact(tx, actor, emilId, contactInput),
    setContactStatus: (tx, actor) => accounts.setContactStatus(tx, actor, emilId, "inactive"),
    newContactSetupLink: (tx, actor) => accounts.newContactSetupLink(tx, actor, emilId),
    listContactsForStaff: (_tx, actor) => accounts.listContactsForStaff(actor, nordlysId),
    getContactForStaff: (_tx, actor) => accounts.getContactForStaff(actor, emilId),
    setUserStatus: (tx, actor) => accounts.setUserStatus(tx, actor, emilId, "inactive"),
    createStaffUser: (tx, actor) => accounts.createStaffUser(tx, actor, { ...contactInput, email: "role-staff@role.example" }),
    updateStaffUser: (tx, actor) => accounts.updateStaffUser(tx, actor, idaId, contactInput),
    setStaffStatus: (tx, actor) => accounts.setStaffStatus(tx, actor, idaId, "inactive"),
    newStaffSetupLink: (tx, actor) => accounts.newStaffSetupLink(tx, actor, idaId),
    listStaffUsers: (_tx, actor) => accounts.listStaffUsers(actor),
    getStaffUserForStaff: (_tx, actor) => accounts.getStaffUserForStaff(actor, idaId),
  },
  auth: {
    assertStaff: async (_tx, actor) => auth.assertStaff(actor),
  },
  images: {
    listLibrary: (_tx, actor) => images.listLibrary(actor, { page: 1 }),
    getLibraryImage: (_tx, actor) => images.getLibraryImage(actor, none()),
    publishImage: (_tx, actor) => images.publishImage(actor, none()),
    archiveImage: (_tx, actor) => images.archiveImage(actor, none()),
    discardDraft: (_tx, actor) => images.discardDraft(actor, none()),
    restoreImage: (_tx, actor) => images.restoreImage(actor, none()),
    saveAccess: (_tx, actor) =>
      images.saveAccess(actor, none(), { version: 1, visibility: "public", priceTier: "free", clients: { added: [], removed: [] } }),
    createUploadRows: (tx, actor) => images.createUploadRows(tx, actor, { filenames: ["role-test.jpg"] }),
    completeUpload: (_tx, actor) => images.completeUpload(actor, none(), emptyBody, 0),
    getDerivedFile: (_tx, actor) => images.getDerivedFile(actor, none(), "thumbnail"),
    getStaffCopySource: (_tx, actor) => images.getStaffCopySource(actor, none()),
    listBatchUploads: (_tx, actor) => images.listBatchUploads(actor, none()),
    listBatches: (_tx, actor) => images.listBatches(actor),
    getDraftFields: (_tx, actor) => images.getDraftFields(actor, none()),
    updateDraftField: (_tx, actor) =>
      images.updateDraftField(actor, { imageId: none(), version: 1, field: { name: "title", value: "Role test" } }),
    saveImageEdits: (_tx, actor) =>
      images.saveImageEdits(actor, {
        imageId: none(),
        version: 1,
        access: { visibility: "public", priceTier: "free", clients: { added: [], removed: [] } },
        fields: [{ name: "title", value: "Role test" }],
        keywords: { added: [], removed: [] },
      }),
    getBatchSettings: (_tx, actor) => images.getBatchSettings(actor, none()),
    saveBatchSettings: (_tx, actor) =>
      images.saveBatchSettings(actor, none(), { version: 1, settings: { ...ROLE_TEST_SETTINGS, clientIds: [], keywords: [] } }),
    applyBatchSettings: (_tx, actor) =>
      images.applyBatchSettings(actor, none(), { version: 1, settings: { ...ROLE_TEST_SETTINGS, clientIds: [], keywords: [] } }),
    retryFailedImages: (_tx, actor) => images.retryFailedImages(actor, { imageId: none() }),
  },
  downloads: {
    staffCopy: (_tx, actor) => downloads.staffCopy(actor, none()),
  },
  licences: {
    listLicences: (_tx, actor) => licences.listLicences(actor, { page: 1, filters: licences.NO_LICENCE_LOG_FILTERS }),
    listActiveImageLicences: (_tx, actor) => licences.listActiveImageLicences(actor, none()),
    revokeLicences: (_tx, actor) => licences.revokeLicences(actor, { imageId: none(), licenceIds: [none()], reason: "Role test" }),
    listClientLicencesForStaff: (_tx, actor) => licences.listClientLicencesForStaff(actor, nordlysId),
    getLicenceSettingsView: (_tx, actor) => licences.getLicenceSettingsView(actor),
    saveLicenceSettings: (_tx, actor) => licences.saveLicenceSettings(actor, { price: "", text: "" }),
  },
  activity: {
    listActions: (_tx, actor) => activity.listActions(actor),
  },
  ai: {
    latestSuccessfulRun: (_tx, actor) => ai.latestSuccessfulRun(actor, none()),
    getAiSettingsView: (_tx, actor) => ai.getAiSettingsView(actor),
    saveAiSettings: (_tx, actor) => ai.saveAiSettings(actor, { provider: "", model: "", effort: "", apiKey: "" }),
    removeAiKey: (_tx, actor) => ai.removeAiKey(actor),
  },
};

// Called with a staff Actor: each must throw Forbidden. A contact's client and user come from the Actor.
const CONTACT_ONLY: Lists = {
  access: {
    getClientImage: (tx, actor) => access.getClientImage(actor, none(), tx),
    listClientImages: (_tx, actor) => access.listClientImages(actor, { page: 1 }),
    countOwnImages: (_tx, actor) => access.countOwnImages(actor),
    listNewClientImages: (_tx, actor) => access.listNewClientImages(actor, new Date(), 24),
    visibleImageIds: (_tx, actor) => access.visibleImageIds(actor, [none()]),
  },
  auth: {
    assertContact: async (_tx, actor) => auth.assertContact(actor),
  },
  licences: {
    checkOutCart: (_tx, actor) => licences.checkOutCart(actor),
    addToCart: (_tx, actor) => licences.addToCart(actor, none()),
    removeFromCart: (_tx, actor) => licences.removeFromCart(actor, none()),
    listCart: (_tx, actor) => licences.listCart(actor),
    cartCount: (_tx, actor) => licences.cartCount(actor),
    grantLicence: (tx, actor) =>
      licences.grantLicence(tx, actor, { imageId: none(), source: "purchase", licenceTypeId: none(), priceMinor: 9000, currency: "USD" }),
    grantFreeLicence: (tx, actor) => licences.grantFreeLicence(tx, actor, none()),
    getClientLicence: (_tx, actor) => licences.getClientLicence(actor, none()),
    getActiveImageLicence: (_tx, actor) => licences.getActiveImageLicence(actor, none()),
    listClientLicences: (_tx, actor) => licences.listClientLicences(actor),
  },
  images: {
    getClientCopySource: (_tx, actor) => images.getClientCopySource(actor, { id: none(), canDownload: true }),
  },
  downloads: {
    clientCopy: (_tx, actor) => downloads.clientCopy(actor, none()),
    clientZip: (_tx, actor) => downloads.clientZip(actor, [none()]),
  },
};

// Neither role's assertion applies. Each takes no Actor (checked below), with the reason in one line.
const EXEMPT: Record<string, Record<string, string>> = {
  access: {
    clientMaySeeLocation: "pure rule: false in v1, for every caller",
    parseClientQuery: "pure input check of the client lists' search params",
  },
  accounts: {
    createClient: "seed and test factories only; never imported under src/app (checked below)",
    createUser: "seed, test factories and accounts' own staff functions only; never imported under src/app",
    getClient: "display read of a client's name and status, called after a guard",
    getUser: "display read of the signed-in user for the shell, called after a guard",
    getShowCaptions: "the caller's own display choice, read with the guard's actor.userId",
    setShowCaptions: "the caller's own display choice, written with the guard's actor.userId",
    listActiveClients: "display read for staff forms and the seed, called after a guard",
    listActiveStaff: "display read for the account-manager choice, called after a guard",
    isValidPhone: "pure input check",
  },
  activity: {
    record: "called by module write functions inside their transaction, after they asserted the role",
  },
  ai: {
    generate: "system job: runs one AI provider call for images.generateMetadata, no user input",
    mockReceivedInputs: "test hook of the mock provider",
  },
  auth: {
    landingPathFor: "pure: picks the landing path from a role, asserts nothing",
    setSessionCookie: "auth flow: sets the cookie after login or a redeemed setup link",
    currentActor: "auth flow: the public root redirect reads who is signed in",
    endCurrentSession: "auth flow: ends only the caller's own session",
    requireStaff: "the guard itself",
    requireContact: "the guard itself",
    requireUser: "the guard itself",
    assertSameOrigin: "CSRF check on a request, not on a role",
    safeReturnTo: "pure check of a return-to path",
    login: "auth flow: how a user gets an Actor",
    getPreviousLoginAt: "the caller's own login time, read with the guard's actor.userId",
    logout: "auth flow: deletes the session of the given token",
    resolveSession: "auth flow: turns a session token into an Actor",
    setPassword: "seed and test factories only; never imported under src/app (checked below)",
    isSetupLinkValid: "auth flow: the setup link is the credential",
    issueSetupLink: "called by accounts inside a staff function that asserted the role",
    endUserSessions: "called by accounts inside a staff function that asserted the role",
    redeemSetupLink: "auth flow: the setup link is the credential",
  },
  downloads: {
    zipEntryNames: "pure: names ZIP entries from file names",
  },
  images: {
    altFor: "pure display helper",
    displayTitle: "pure display helper",
    pageWindow: "pure paging helper",
    parseTerms: "pure: splits a search query into terms",
    buildSearchCondition: "pure: builds a SQL condition, reads nothing",
    parseLibraryQuery: "pure input check of the Library's search params",
    libraryFilterCondition: "pure: builds a SQL condition, reads nothing",
    generateMetadata: "system job: runs after an upload completes, never from user input",
    failInterruptedGenerations: "system job at app start",
    sweepStaleUploads: "system job at app start",
    UploadRejected: "error class",
    DraftFieldInvalid: "error class",
    validateDraftField: "pure input check of one edited field",
    removeRevokedClients: "called by licences.revokeLicences inside its transaction, after it asserted the staff role",
  },
  licences: {
    formatAmount: "pure display helper",
    formatPrice: "pure display helper",
    cartTotal: "pure display helper",
    parseLicenceLogQuery: "pure input check of the Licences search params",
    hasLicenceLogFilters: "pure: reads only its argument",
    currentLicenceType: "display read of the one licence type, for either role after a guard",
    currentLicenceText: "display read of the licence terms, for either role after a guard",
    ensureStandardLicenceType: "seed only; never imported under src/app (checked below)",
    validateLicenceSettings: "pure input check of the licence settings form",
  },
  media: {
    makeAiInput: "file work for images; media owns no tables and is called only from images",
    buildStaffCopy: "file work for downloads, called after images asserted the role and found the file version",
    buildClientCopy: "file work for downloads, called after access decided the image is the client's own",
    buildZip: "file work for downloads, called with client copies that were built after access decided each image",
    MediaRejected: "error class",
    clearTempFiles: "system job at app start",
    deleteStoredFiles: "file work for images, called after images asserted the role and deleted the image",
    discardUploadFiles: "file work for images, called after images asserted the role",
    openDerivedFile: "file work, called after images or access decided the actor may have the file",
    readStagedMetadata: "file work for images, called after images asserted the role",
    stageDerivedFiles: "file work for images, called after images asserted the role",
    storeStagedFiles: "file work for images, called after images asserted the role",
    receiveUpload: "file work for images, called after images asserted the role",
  },
};

// Functions that only the seed and the test factories may call: they take no Actor (decided in 2.4).
const SEED_ONLY = ["createClient", "createUser", "setPassword", "ensureStandardLicenceType"];

// The parameter list of a function or class constructor, as written in its source.
function parameterList(fn: (...args: never[]) => unknown): string {
  const source = fn.toString();
  const start = source.indexOf("(");
  if (start < 0) return "";
  let depth = 0;
  for (let i = start; i < source.length; i++) {
    if (source[i] === "(") depth++;
    if (source[i] === ")" && --depth === 0) return source.slice(start + 1, i);
  }
  return source.slice(start + 1);
}

const moduleNames = readdirSync(MODULES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && readdirSync(path.join(MODULES_DIR, entry.name)).includes("index.ts"))
  .map((entry) => entry.name);

const exportsOf: Record<string, Record<string, unknown>> = {};

const db = getDb();
const ROLLBACK = new Error("rollback");
let jonas: Actor;
let ida: Actor;

beforeAll(async () => {
  for (const name of moduleNames) {
    exportsOf[name] = await import(pathToFileURL(path.join(MODULES_DIR, name, "index.ts")).href);
  }
  jonas = (await loginAs(fixtureUsers.jonas)).actor;
  ida = (await loginAs(fixtureUsers.ida)).actor;
  idaId = ida.userId;
  const emil = (await loginAs(fixtureUsers.emil)).actor;
  emilId = emil.userId;
  nordlysId = emil.clientId!;
});

// Runs the call in a transaction that is always rolled back, and returns what it threw.
async function thrownBy(call: Call, actor: Actor): Promise<unknown> {
  let thrown: unknown = "nothing was thrown";
  await db
    .transaction(async (tx) => {
      try {
        await call(tx, actor);
      } catch (error) {
        thrown = error;
      }
      throw ROLLBACK;
    })
    .catch((error) => {
      if (error !== ROLLBACK) throw error;
    });
  return thrown;
}

describe("every exported module function is classified (Story 2.4)", () => {
  it("finds the modules", () => {
    expect(moduleNames).toEqual(expect.arrayContaining(["access", "accounts", "auth", "images", "licences", "media"]));
  });

  it("puts each exported function in exactly one list", () => {
    const problems: string[] = [];
    for (const name of moduleNames) {
      const functions = Object.entries(exportsOf[name]).filter(([, value]) => typeof value === "function");
      for (const [exported] of functions) {
        const lists = [STAFF_ONLY[name], CONTACT_ONLY[name], EXEMPT[name]].filter((list) => list && exported in list);
        if (lists.length === 0) problems.push(`${name}.${exported} is not classified: add it to STAFF_ONLY, CONTACT_ONLY or EXEMPT`);
        if (lists.length > 1) problems.push(`${name}.${exported} is in more than one list`);
      }
      // A listed name that is no longer exported is a stale entry.
      for (const list of [STAFF_ONLY[name], CONTACT_ONLY[name], EXEMPT[name]]) {
        for (const listed of Object.keys(list ?? {})) {
          if (typeof exportsOf[name][listed] !== "function") problems.push(`${name}.${listed} is listed but not exported`);
        }
      }
    }
    for (const listed of [STAFF_ONLY, CONTACT_ONLY, EXEMPT]) {
      for (const name of Object.keys(listed)) if (!moduleNames.includes(name)) problems.push(`module ${name} is listed but has no index.ts`);
    }
    expect(problems).toEqual([]);
  });

  it("exempts no function that takes an Actor", () => {
    const takingActor = Object.entries(EXEMPT).flatMap(([name, list]) =>
      Object.keys(list)
        .filter((exported) => /\bactor\b/i.test(parameterList(exportsOf[name][exported] as () => unknown)))
        .map((exported) => `${name}.${exported}`),
    );
    expect(takingActor).toEqual([]);
  });

  it("gives every exemption a reason", () => {
    for (const list of Object.values(EXEMPT)) for (const reason of Object.values(list)) expect(reason.trim().length).toBeGreaterThan(10);
  });
});

describe("staff-only module functions refuse a contact Actor", () => {
  for (const [name, list] of Object.entries(STAFF_ONLY)) {
    for (const [exported, call] of Object.entries(list)) {
      it(`${name}.${exported} throws Forbidden for Jonas`, async () => {
        expect(await thrownBy(call, jonas)).toBeInstanceOf(Forbidden);
      });
    }
  }
});

describe("contact-only module functions refuse a staff Actor", () => {
  for (const [name, list] of Object.entries(CONTACT_ONLY)) {
    for (const [exported, call] of Object.entries(list)) {
      it(`${name}.${exported} throws Forbidden for Ida`, async () => {
        expect(await thrownBy(call, ida)).toBeInstanceOf(Forbidden);
      });
    }
  }
});

// Every .ts and .tsx file under a folder, recursively.
function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

describe("seed-only functions stay out of the app (Story 2.4, deferred from 2.1)", () => {
  it("no file under src/app imports createClient, createUser, setPassword or ensureStandardLicenceType, or a module's internals", () => {
    const found: string[] = [];
    for (const file of sourceFiles(APP_DIR)) {
      const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false);
      for (const statement of source.statements) {
        if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
        const from = statement.moduleSpecifier;
        if (!from || !ts.isStringLiteral(from) || !from.text.startsWith("@/modules/")) continue;
        // A deep path bypasses index.ts and the classification above. Shared has no index; tests may
        // reach internals such as the session cookie name.
        const deep = /^@\/modules\/([^/]+)\/./.exec(from.text);
        if (deep && deep[1] !== "shared" && !/\.test\.tsx?$/.test(file)) {
          found.push(`${path.relative(APP_DIR, file)} imports ${from.text} instead of its module's index`);
        }
        const bindings = ts.isImportDeclaration(statement) ? statement.importClause?.namedBindings : statement.exportClause;
        // `import * as` or `export *` would hide which functions are used.
        if (!bindings || ts.isNamespaceImport(bindings) || ts.isNamespaceExport(bindings)) {
          if (ts.isExportDeclaration(statement) || bindings) found.push(`${path.relative(APP_DIR, file)} takes all of ${from.text}`);
          continue;
        }
        for (const element of bindings.elements) {
          const imported = (element.propertyName ?? element.name).text;
          if (SEED_ONLY.includes(imported)) found.push(`${path.relative(APP_DIR, file)} imports ${imported}`);
        }
      }
    }
    expect(found).toEqual([]);
  });
});
