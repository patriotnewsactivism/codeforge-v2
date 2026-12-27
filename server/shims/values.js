/**
 * Local stand-in for the `convex/values` validator package.
 *
 * Validators are inert markers: the local runtime stores plain JSON documents
 * and does not need to validate them. They only exist so the app's function
 * modules keep their declarations unchanged.
 *
 * Identical in contract to the original CodeForge backend's shims/values.js.
 */
const val =
  kind =>
  (...args) => ({ __validator: kind, args, isOptional: false });

export const v = {
  id: val("id"),
  string: val("string"),
  number: val("number"),
  float64: val("float64"),
  int64: val("int64"),
  boolean: val("boolean"),
  null: val("null"),
  bytes: val("bytes"),
  any: val("any"),
  literal: val("literal"),
  array: val("array"),
  object: val("object"),
  record: val("record"),
  union: val("union"),
  doc: val("doc"),
  optional: inner => ({
    ...(inner ?? { __validator: "any" }),
    isOptional: true,
  }),
  nullable: inner => ({
    ...(inner ?? { __validator: "any" }),
    isNullable: true,
  }),
};

export class ConvexError extends Error {
  constructor(data) {
    super(
      typeof data === "string" ? data : (data && data.message) || "ConvexError",
    );
    this.name = "ConvexError";
    this.data = data;
  }
}

export default v;
