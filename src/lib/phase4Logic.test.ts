import test from "node:test";
import assert from "node:assert/strict";
import { textDirection } from "./phase4Logic";

test("BUG-1925: the first strong character sets the direction", () => {
  assert.equal(textDirection("QA-RUN29 summary. یہ اردو متن کی جانچ ہے۔ Automation and API testing."), "ltr");
  assert.equal(textDirection("<p>Built APIs for <b>پاکستان</b> clients.</p>"), "ltr");
  assert.equal(textDirection("یہ مکمل اردو متن ہے، 2026 میں۔"), "rtl");
  assert.equal(textDirection("میرا نام Ali ہے اور میں API testing کرتا ہوں۔"), "rtl");
  assert.equal(textDirection("2026 - یہ اردو ہے"), "rtl");
  assert.equal(textDirection("<b>12.</b> שלום world"), "rtl");
  assert.equal(textDirection("Plain English"), "ltr");
  assert.equal(textDirection("&nbsp; 123 -- !!"), "ltr");
  assert.equal(textDirection(""), "ltr");
});
