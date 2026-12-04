import assert from "node:assert/strict";
import { test } from "node:test";
import { ROLE_SETS, buildRoleDocument, findRoleTemplate, isRoleTemplateKey, roleTemplateKey } from "./roleTemplates";

const LEVELS = ["junior", "mid", "senior"] as const;

test("every Software Engineering role has 3 levels that build a resume document", () => {
  assert.equal(ROLE_SETS.length, 8);
  for (const set of ROLE_SETS) {
    for (const level of LEVELS) {
      const key = roleTemplateKey(set.dept, set.field, level);
      assert.ok(isRoleTemplateKey(key), key);
      assert.ok(findRoleTemplate(key), `missing ${key}`);
      const doc = buildRoleDocument(key);
      assert.ok(doc, `no doc for ${key}`);
      assert.match(doc.title, /Resume$/);
      assert.ok(doc.templateId.startsWith("tmpl-landing-role-se-"), doc.templateId);
      const json = JSON.stringify(doc.content);
      assert.ok(json.includes("sampleFields"), `${key} content is not marked as sample`);
    }
  }
});

test("unknown or malformed keys are rejected", () => {
  assert.equal(buildRoleDocument("software-engineering--nope--junior"), null);
  assert.equal(isRoleTemplateKey("../etc--x--junior"), false);
  assert.equal(isRoleTemplateKey("software-engineering--backend--lead"), false);
});
