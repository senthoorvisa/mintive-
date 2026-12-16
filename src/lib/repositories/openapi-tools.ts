import { load, JSON_SCHEMA } from "js-yaml";
import { z } from "zod";
import type { Json } from "@/lib/security/signed-record";
import type { ToolSpec } from "./manifest-demo";
type Dict = Record<string, Json>;
function record(v: unknown): Dict {
  if (!v || Array.isArray(v) || typeof v !== "object")
    throw Error("Expected an OpenAPI object.");
  return v as Dict;
}
export const sampleSpec = {
  openapi: "3.1.0",
  info: { title: "Demo notes", version: "1" },
  paths: {
    "/notes/{id}": {
      get: {
        operationId: "get_note",
        summary: "Find a note",
        parameters: [
          {
            in: "path",
            name: "id",
            required: true,
            schema: { type: "string" },
          },
        ],
      },
    },
  },
};
export function convertOpenAPI(source: unknown) {
  if (
    typeof source === "string" &&
    (source.length > 131072 || /(^|\s)[&*][\w-]/m.test(source))
  )
    throw Error("Use a small alias-free specification.");
  const doc = record(
    typeof source === "string" ? load(source, { schema: JSON_SCHEMA }) : source,
  );
  if (!/^3\.[01]\.\d+$/.test(String(doc.openapi)))
    throw Error("Use OpenAPI 3.0 or 3.1.");
  let remaining = 12000;
  function resolve(v: Json, depth = 0): Json {
    if (--remaining < 0 || depth > 32)
      throw Error("Recursive or oversized specification.");
    if (Array.isArray(v)) return v.map((x) => resolve(x, depth + 1));
    if (!v || typeof v !== "object") return v;
    if (typeof v.$ref === "string") {
      if (!v.$ref.startsWith("#/"))
        throw Error("Only in-document references are supported.");
      let node: Json = doc;
      for (const part of v.$ref.slice(2).split("/")) {
        const key = part.replaceAll("~1", "/").replaceAll("~0", "~"),
          data = record(node);
        if (!Object.hasOwn(data, key)) throw Error("Missing reference.");
        node = data[key];
      }
      return resolve(node, depth + 1);
    }
    return Object.fromEntries(
      Object.entries(v)
        .filter(([key]) => !["examples", "example", "default"].includes(key))
        .map(([k, x]) => [k, resolve(x, depth + 1)]),
    );
  }
  const tools: ToolSpec[] = [],
    operations: Record<string, { path: string; method: string }> =
      Object.create(null);
  for (const [path, value] of Object.entries(record(doc.paths))) {
    if (
      !path.startsWith("/") ||
      path.startsWith("//") ||
      path.includes("..") ||
      /[?#]/.test(path)
    )
      throw Error("Invalid API path.");
    const item = record(value);
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      if (!Object.hasOwn(item, method)) continue;
      const op = record(item[method]),
        name = String(op.operationId ?? method + "_" + path)
          .replace(/[^\w-]+/g, "_")
          .replace(/_+/g, "_")
          .replace(/_$/, "");
      if (
        !/^[a-zA-Z][\w-]{0,99}$/.test(name) ||
        Object.hasOwn(operations, name)
      )
        throw Error("Supply unique operation IDs.");
      const properties: Dict = Object.create(null),
        required = new Set<string>();
      for (const params of [item.parameters ?? [], op.parameters ?? []]) {
        if (!Array.isArray(params)) throw Error("Invalid parameters.");
        for (const entry of params) {
          const p = record(resolve(entry)),
            field = z
              .string()
              .regex(/^[\w.-]+$/)
              .parse(p.name);
          if (/^(authorization|cookie|x-api-key)$/i.test(field)) continue;
          if (field === "body") throw Error("Reserved body parameter.");
          properties[field] = {
            ...record(p.schema ?? { type: "string" }),
            "x-in": String(p.in),
          };
          if (p.required || p.in === "path") required.add(field);
          else required.delete(field);
        }
      }
      if (op.requestBody) {
        const body = record(resolve(op.requestBody)),
          content = record(body.content),
          media = record(
            content["application/json"] ?? Object.values(content)[0],
          );
        properties.body = media.schema ?? { type: "object" };
        if (body.required) required.add("body");
      }
      const description = String(
        op.summary ?? op.description ?? method.toUpperCase() + " " + path,
      ).slice(0, 1024);
      tools.push({
        name,
        description,
        inputSchema: {
          type: "object",
          properties,
          required: [...required],
          additionalProperties: false,
        },
      });
      operations[name] = { path, method: method.toUpperCase() };
    }
  }
  if (!tools.length || tools.length > 256)
    throw Error("Provide 1–256 supported operations.");
  return { tools, operations };
}
export function validateArgs(schema: Json, input: Json): void {
  const s = record(schema);
  if (Array.isArray(s.enum) && !s.enum.includes(input))
    throw Error("Invalid choice.");
  if (input === null && s.nullable === true) return;
  if (s.type === "object" || s.properties) {
    const values = record(input),
      props = record(s.properties ?? {});
    if (
      Array.isArray(s.required) &&
      s.required.some((k) => !Object.hasOwn(values, String(k)))
    )
      throw Error("Missing tool argument.");
    for (const [k, v] of Object.entries(values)) {
      if (Object.hasOwn(props, k)) validateArgs(props[k], v);
      else if (s.additionalProperties === false)
        throw Error("Unknown tool argument.");
    }
  } else if (s.type === "array") {
    if (!Array.isArray(input)) throw Error("Expected array.");
    if (s.items) for (const value of input) validateArgs(s.items, value);
  } else if (
    s.type === "integer"
      ? !Number.isInteger(input)
      : typeof s.type === "string" && typeof input !== s.type
  )
    throw Error("Invalid tool argument type.");
}
