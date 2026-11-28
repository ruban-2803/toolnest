import { JSON_SCHEMA, dump as dumpYAML, load as loadYAML } from "js-yaml";
import { XMLBuilder, XMLParser, XMLValidator } from "fast-xml-parser";

const MAX_INPUT_LENGTH = 1_000_000;
const TOOLNEST_NAMESPACE = "urn:toolnest:json";
const XML_NAME_PATTERN = /^[A-Za-z_][A-Za-z0-9._-]*$/u;

function requireSource(source, format) {
  if (typeof source !== "string" || !source.trim()) {
    throw new Error(`${format} input is empty.`);
  }
  if (source.length > MAX_INPUT_LENGTH) {
    throw new Error(`${format} input is too large. Keep it under 1 MB.`);
  }
}

function assertFiniteNumbers(value, format) {
  const pending = [value];
  const visited = new Set();
  while (pending.length) {
    const current = pending.pop();
    if (typeof current === "number" && !Number.isFinite(current)) {
      throw new Error(`${format} numbers must be within JSON's finite numeric range.`);
    }
    if (current && typeof current === "object" && !visited.has(current)) {
      visited.add(current);
      for (const child of Object.values(current)) pending.push(child);
    }
  }
}

function parseJSON(source) {
  requireSource(source, "JSON");
  try {
    const value = JSON.parse(source);
    assertFiniteNumbers(value, "JSON");
    return value;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(`Invalid JSON: ${error.message}`);
    throw error;
  }
}

export function jsonToYAML(source) {
  return dumpYAML(parseJSON(source), {
    schema: JSON_SCHEMA,
    lineWidth: 100,
    noRefs: true,
    noCompatMode: true
  });
}

export function yamlToJSON(source) {
  requireSource(source, "YAML");
  try {
    const value = loadYAML(source, { schema: JSON_SCHEMA });
    assertFiniteNumbers(value, "YAML");
    const hasDocumentContent = source.split(/\r?\n/u).some((line) => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith("#") && !/^(?:---|\.\.\.)(?:\s+#.*)?$/u.test(trimmed);
    });
    const normalized = value === undefined || (value === "" && !hasDocumentContent) ? null : value;
    return JSON.stringify(normalized, null, 2);
  } catch (error) {
    const location = Number.isInteger(error.mark?.line) ? ` at line ${error.mark.line + 1}` : "";
    throw new Error(`Invalid YAML${location}: ${error.message}`);
  }
}

function validateXMLName(name, label) {
  if (!XML_NAME_PATTERN.test(name) || /^xml/iu.test(name)) {
    throw new Error(`${label} must be a valid XML name: start with a letter or underscore and contain only letters, numbers, dots, hyphens, or underscores.`);
  }
}

function validateXMLText(value, path) {
  if (/[^\u0009\u000A\u000D\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value)) {
    throw new Error(`The value at ${path} contains a character that XML 1.0 cannot represent.`);
  }
}

function encodeXMLNode(value, path, depth = 0) {
  if (depth > 200) throw new Error("JSON is nested too deeply to convert to XML.");
  const node = Object.create(null);

  if (value === null) {
    node["@tn:null"] = "true";
    return node;
  }
  if (Array.isArray(value)) {
    node["@tn:type"] = "array";
    if (value.length === 0) {
      node["@tn:empty"] = "true";
    } else {
      node.item = value.map((item, index) => encodeXMLNode(item, `${path}[${index}]`, depth + 1));
    }
    return node;
  }
  if (typeof value === "object") {
    node["@tn:type"] = "object";
    for (const [key, child] of Object.entries(value)) {
      validateXMLName(key, `JSON key "${key}" at ${path}`);
      node[key] = encodeXMLNode(child, `${path}.${key}`, depth + 1);
    }
    return node;
  }
  if (typeof value === "string") validateXMLText(value, path);
  node["@tn:type"] = typeof value;
  node["#text"] = String(value);
  return node;
}

export function jsonToXML(source, rootName = "root") {
  validateXMLName(rootName, "Root element name");
  const value = parseJSON(source);
  const root = encodeXMLNode(value, "$");
  root["@xmlns:tn"] = TOOLNEST_NAMESPACE;
  const builder = new XMLBuilder({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    textNodeName: "#text",
    format: true,
    indentBy: "  ",
    suppressEmptyNode: false,
    suppressBooleanAttributes: false
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build({ [rootName]: root })}`;
}

function invalidXML(message, line) {
  const location = Number.isInteger(line) ? ` at line ${line}` : "";
  throw new Error(`Invalid XML${location}: ${message}`);
}

function checkXMLSource(source) {
  requireSource(source, "XML");
  if (/<!DOCTYPE\b|<!ENTITY\b/iu.test(source)) {
    invalidXML("DOCTYPE and entity declarations are not supported.");
  }
  const validation = XMLValidator.validate(source);
  if (validation !== true) {
    invalidXML(validation.err.msg, validation.err.line);
  }
}

function makeXMLParser() {
  return new XMLParser({
    ignoreDeclaration: true,
    ignorePiTags: true,
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    textNodeName: "#text",
    parseAttributeValue: false,
    parseTagValue: false,
    trimValues: false
  });
}

function decodeMarkedNode(node, hasToolNestNamespace) {
  if (!hasToolNestNamespace || !node || typeof node !== "object" || Array.isArray(node)) {
    return null;
  }
  const attributes = Object.keys(node).filter((key) => key.startsWith("@"));
  const children = Object.keys(node).filter((key) => !key.startsWith("@") && key !== "#text");
  const hasOnlyAttributes = (allowed) => attributes.every((key) => allowed.includes(key));
  const hasOnlyChildren = (allowed) => children.every((key) => allowed.includes(key));
  const hasOnlyFormattingText = !Object.hasOwn(node, "#text") || /^\s*$/u.test(node["#text"]);

  if (node["@tn:null"] === "true") {
    if (!hasOnlyAttributes(["@tn:null", "@xmlns:tn"]) || children.length || !hasOnlyFormattingText) {
      invalidXML("The tn:null marker cannot contain other attributes, elements, or text.");
    }
    return { matched: true, value: null };
  }

  if (node["@tn:type"] === "array") {
    if (!hasOnlyAttributes(["@tn:type", "@tn:empty", "@xmlns:tn"]) || !hasOnlyChildren(["item"]) || !hasOnlyFormattingText) {
      invalidXML("A ToolNest array marker can contain only item elements.");
    }
    if (node["@tn:empty"] !== undefined && node["@tn:empty"] !== "true") {
      invalidXML("The tn:empty marker must be true when present.");
    }
    const items = node.item === undefined ? [] : Array.isArray(node.item) ? node.item : [node.item];
    if (node["@tn:empty"] === "true" && items.length) {
      invalidXML("An empty-array marker cannot contain item elements.");
    }
    return { matched: true, value: node["@tn:empty"] === "true" ? [] : items.map((item) => decodeXMLNode(item, true)) };
  }
  if (node["@tn:type"] === "object") {
    if (node["@tn:null"] !== undefined || node["@tn:empty"] !== undefined) {
      invalidXML("The ToolNest object marker conflicts with another type marker.");
    }
    return { matched: true, value: decodeUnmarkedNode(node, true) };
  }
  if (node["@tn:type"] === "string" || node["@tn:type"] === "number" || node["@tn:type"] === "boolean") {
    if (!hasOnlyAttributes(["@tn:type", "@xmlns:tn"]) || children.length) {
      invalidXML("A ToolNest scalar marker cannot contain attributes or child elements.");
    }
    const text = typeof node === "string" ? node : node["#text"] ?? "";
    if (node["@tn:type"] === "string") return { matched: true, value: text };
    if (node["@tn:type"] === "boolean") {
      if (text !== "true" && text !== "false") invalidXML(`Expected a boolean value but found "${text}".`);
      return { matched: true, value: text === "true" };
    }
    let number;
    try {
      number = JSON.parse(text);
    } catch {
      invalidXML(`Expected a finite number but found "${text}".`);
    }
    if (typeof number !== "number" || !Number.isFinite(number)) invalidXML(`Expected a finite number but found "${text}".`);
    return { matched: true, value: number };
  }
  return null;
}

function decodeUnmarkedNode(node, hasToolNestNamespace) {
  if (typeof node !== "object" || node === null || Array.isArray(node)) return node;

  const entries = Object.entries(node);
  const attributes = entries.filter(([key]) => key.startsWith("@"));
  const children = entries.filter(([key]) => !key.startsWith("@") && key !== "#text");
  const textPresent = Object.hasOwn(node, "#text");

  if (attributes.length === 0 && children.length === 0) {
    return textPresent ? node["#text"] : "";
  }

  const result = Object.create(null);
  for (const [key, value] of attributes) {
    if (hasToolNestNamespace && key === "@xmlns:tn" && value === TOOLNEST_NAMESPACE) continue;
    if (hasToolNestNamespace && key === "@tn:type"
      && ["array", "object", "string", "number", "boolean"].includes(value)) continue;
    if (hasToolNestNamespace && key === "@tn:null" && value === "true") continue;
    if (hasToolNestNamespace && key === "@tn:empty" && value === "true" && node["@tn:type"] === "array") continue;
    result[key] = value;
  }
  for (const [key, value] of children) {
    result[key] = Array.isArray(value)
      ? value.map((item) => decodeXMLNode(item, hasToolNestNamespace))
      : decodeXMLNode(value, hasToolNestNamespace);
  }
  if (textPresent && !(children.length && /^\s*$/u.test(node["#text"]))) {
    result["#text"] = node["#text"];
  }
  return result;
}

function decodeXMLNode(node, hasToolNestNamespace) {
  const namespaceActive = hasToolNestNamespace
    && !(node && typeof node === "object" && Object.hasOwn(node, "@xmlns:tn") && node["@xmlns:tn"] !== TOOLNEST_NAMESPACE);
  const marked = decodeMarkedNode(node, namespaceActive);
  return marked?.matched ? marked.value : decodeUnmarkedNode(node, namespaceActive);
}

export function xmlToJSON(source) {
  checkXMLSource(source);
  let parsed;
  try {
    parsed = makeXMLParser().parse(source);
  } catch (error) {
    throw new Error(`Invalid XML: ${error.message}`);
  }

  const roots = Object.entries(parsed);
  if (roots.length !== 1) invalidXML("Provide exactly one root element.");
  const [rootName, rootNode] = roots[0];
  const hasToolNestNamespace = rootNode && typeof rootNode === "object"
    && rootNode["@xmlns:tn"] === TOOLNEST_NAMESPACE;
  const result = Object.create(null);
  result[rootName] = decodeXMLNode(rootNode, hasToolNestNamespace);
  return JSON.stringify(result, null, 2);
}
