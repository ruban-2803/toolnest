import assert from "node:assert/strict";
import test from "node:test";
import { load as loadYAML } from "js-yaml";
import { XMLValidator } from "fast-xml-parser";
import { jsonToXML, jsonToYAML, xmlToJSON, yamlToJSON } from "../src/scripts/data-converters.js";

test("JSON to YAML and YAML to JSON preserve nested JSON-compatible values", () => {
  const value = {
    name: "ToolNest & friends",
    nested: { unicode: "日本語 🌱", count: 42, active: true, missing: null },
    list: ["a: b", 0, false],
    emptyObject: {},
    emptyArray: []
  };
  const yaml = jsonToYAML(JSON.stringify(value));
  assert.deepEqual(loadYAML(yaml), value);
  assert.deepEqual(JSON.parse(yamlToJSON(yaml)), value);
});

test("JSON to YAML validates JSON and rejects numbers outside the finite range", () => {
  assert.throws(() => jsonToYAML('{"broken":}'), /Invalid JSON/u);
  assert.throws(() => jsonToYAML("1e400"), /finite numeric range/u);
});

test("YAML to JSON reports line information and rejects custom tags", () => {
  assert.throws(() => yamlToJSON("items:\n  - first\n - invalid"), /Invalid YAML at line 3/u);
  assert.throws(() => yamlToJSON("value: !custom tag"), /Invalid YAML/u);
  assert.equal(yamlToJSON("---"), "null");
});

test("JSON to XML emits valid XML and preserves JSON types and structure on conversion", () => {
  const value = {
    text: 'A & <B> "quoted"',
    count: 42,
    enabled: false,
    nothing: null,
    nested: { unicode: "தமிழ்" },
    values: [1, "two", null, []],
    emptyArray: [],
    emptyObject: {}
  };
  const xml = jsonToXML(JSON.stringify(value), "configuration");
  assert.equal(XMLValidator.validate(xml), true);
  assert.match(xml, /<configuration\b/u);
  assert.match(xml, /A &amp; &lt;B&gt; &quot;quoted&quot;/u);
  assert.deepEqual(JSON.parse(xmlToJSON(xml)), { configuration: value });
});

test("JSON to XML validates element names and XML 1.0 characters", () => {
  assert.throws(() => jsonToXML('{"not valid":1}'), /not valid.*XML/u);
  assert.throws(() => jsonToXML('{"value":"\\u0000"}'), /XML 1\.0/u);
  assert.throws(() => jsonToXML('{"ok":1}', "bad root"), /Root element name/u);
});

test("XML to JSON preserves attributes, repeated elements, text, and empty values", () => {
  assert.deepEqual(JSON.parse(xmlToJSON(
    '<catalog source="local"><item id="1">Book</item><item id="2">Map</item><empty/><text>plain</text></catalog>'
  )), {
    catalog: {
      "@source": "local",
      item: [{ "@id": "1", "#text": "Book" }, { "@id": "2", "#text": "Map" }],
      empty: "",
      text: "plain"
    }
  });
  assert.deepEqual(JSON.parse(xmlToJSON("<root><value>one</value><value>two</value></root>")), {
    root: { value: ["one", "two"] }
  });
});

test("XML to JSON reports malformed XML and refuses entity declarations", () => {
  assert.throws(() => xmlToJSON("<root>\n<child></root>"), /Invalid XML at line 2/u);
  assert.throws(() => xmlToJSON('<!DOCTYPE root [<!ENTITY x "unsafe">]><root>&x;</root>'), /DOCTYPE and entity declarations/u);
  assert.throws(() => xmlToJSON("<root/><other/>"), /exactly one root element/u);
});

test("Converters reject empty and excessively large input", () => {
  assert.throws(() => jsonToYAML(" "), /input is empty/u);
  assert.throws(() => yamlToJSON(""), /input is empty/u);
  assert.throws(() => xmlToJSON("x".repeat(1_000_001)), /too large/u);
});
