import assert from "node:assert/strict";
import test from "node:test";
import { readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { getRelatedLinks, TOOL_CATEGORIES, TOOLS } from "../src/config/tools.js";

const toolPagesDirectory = fileURLToPath(new URL("../src/pages/tools/", import.meta.url));

test("every registry tool has a page and every tool page is in the registry", async () => {
  const pageIds = (await readdir(toolPagesDirectory)).filter((name) => name.endsWith(".astro")).map((name) => name.replace(/\.astro$/u, "")).sort();
  const registryIds = TOOLS.map((tool) => tool.id).sort();
  assert.deepEqual(registryIds, pageIds);
});

test("registry entries are unique, categorised and reference real related tools", () => {
  const ids = new Set(TOOLS.map((tool) => tool.id));
  const categories = new Set(TOOL_CATEGORIES.map((category) => category.id));
  assert.equal(ids.size, TOOLS.length, "tool IDs must be unique");
  for (const tool of TOOLS) {
    assert.match(tool.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/u);
    assert.ok(categories.has(tool.category), `${tool.id} has an unknown category`);
    assert.ok(tool.name && tool.summary && tool.format, `${tool.id} is missing card text`);
    assert.ok(tool.related.length >= 2, `${tool.id} should link to at least two related tools`);
    for (const relatedId of tool.related) {
      assert.ok(ids.has(relatedId), `${tool.id} links to unknown tool ${relatedId}`);
      assert.notEqual(relatedId, tool.id, `${tool.id} links to itself`);
    }
    assert.equal(new Set(tool.related).size, tool.related.length, `${tool.id} has duplicate related tools`);
    assert.equal(getRelatedLinks(tool.id).length, tool.related.length);
  }
});
