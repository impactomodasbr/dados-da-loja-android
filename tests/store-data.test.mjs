import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { applyPatch, normalizePatch, renderDataFile, validatePatch } from "../src/main/assets/store-data.js";

const STORE = {
  name: "Impacto Modas",
  category: "Loja de roupas",
  phone: "+55 37 99999-0000",
  instagram: "@impactomodas",
  address: {
    street: "Rua Benedito Valadares, 324",
    district: "Centro",
    city: "Pará de Minas",
    state: "MG",
    zip: "35660-630"
  },
  hours: {
    0: ["09:00", "13:00"],
    1: ["09:00", "18:00"],
    2: ["09:00", "18:00"],
    3: ["09:00", "18:00"],
    4: ["09:00", "18:00"],
    5: ["09:00", "18:00"],
    6: ["09:00", "12:00"]
  }
};

const DATA = {
  STORE,
  GALLERY: [{ src: "assets/galeria/fachada.jpg", alt: "Fachada da loja" }],
  WEEKDAYS: ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]
};

test("normalizePatch: uppercases state and formats CEP", () => {
  assert.deepEqual(normalizePatch({ address: { state: "mg", zip: "30100000" } }), {
    address: { state: "MG", zip: "30100-000" }
  });
});

test("validatePatch: flags bad phone, instagram, state and zip", () => {
  const errors = validatePatch(
    normalizePatch({
      phone: "123",
      instagram: "https://instagram.com/loja",
      address: { state: "mga", zip: "3010" }
    })
  );
  assert.equal(errors.length, 4);
  assert.deepEqual(
    validatePatch(normalizePatch({ phone: "(37) 99999-9999", instagram: "@loja", address: { state: "mg", zip: "30100000" } })),
    []
  );
});

test("validatePatch: flags empty fields and bad hours", () => {
  const errors = validatePatch(
    normalizePatch({
      phone: "",
      instagram: "",
      address: { street: "", state: "", zip: "" },
      hours: { 1: ["22:00", "09:00"], 2: ["", ""], 3: null }
    })
  );
  assert.equal(errors.length, 7);
  assert.ok(errors.some((error) => error.includes("Horário de Segunda")));
  assert.ok(errors.some((error) => error.includes("Horário de Terça")));
});

test("applyPatch: merges nested objects and preserves the original", () => {
  const next = applyPatch(STORE, {
    phone: "+55 37 98888-7777",
    address: { street: "Rua das Flores, 10" },
    hours: { 1: null, 2: ["10:00", "19:00"] }
  });
  assert.equal(next.phone, "+55 37 98888-7777");
  assert.equal(next.address.street, "Rua das Flores, 10");
  assert.equal(next.address.city, "Pará de Minas");
  assert.equal(next.hours[1], null);
  assert.deepEqual(next.hours[2], ["10:00", "19:00"]);
  assert.deepEqual(next.hours[0], STORE.hours[0]);
  assert.equal(STORE.phone, "+55 37 99999-0000");
  assert.equal(STORE.hours[1][0], "09:00");
});

test("renderDataFile: writes a valid module with closed days omitted", async () => {
  const nextStore = applyPatch(STORE, {
    phone: "+55 37 98888-7777",
    address: { street: "Rua das Flores, 10", state: "MG", zip: "30100-000" },
    hours: { 1: null, 2: ["10:00", "19:00"] }
  });
  const text = renderDataFile({ STORE: nextStore, GALLERY: DATA.GALLERY, WEEKDAYS: DATA.WEEKDAYS });
  assert.ok(!text.includes("    1: ["));
  assert.ok(text.includes('    2: ["10:00", "19:00"]'));
  assert.ok(text.includes("@impactomodas"));
  const dir = mkdtempSync(path.join(tmpdir(), "dados-"));
  const file = path.join(dir, "data.mjs");
  try {
    writeFileSync(file, text);
    const reloaded = await import(pathToFileURL(file).href);
    assert.equal(reloaded.STORE.phone, "+55 37 98888-7777");
    assert.equal(reloaded.STORE.address.street, "Rua das Flores, 10");
    assert.equal(reloaded.STORE.hours[1], undefined);
    assert.deepEqual(reloaded.STORE.hours[2], ["10:00", "19:00"]);
    assert.deepEqual(reloaded.STORE.hours[0], STORE.hours[0]);
    assert.equal(reloaded.STORE.instagram, STORE.instagram);
    assert.equal(reloaded.STORE.name, STORE.name);
    assert.deepEqual(reloaded.GALLERY, DATA.GALLERY);
    assert.deepEqual(reloaded.WEEKDAYS, DATA.WEEKDAYS);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
