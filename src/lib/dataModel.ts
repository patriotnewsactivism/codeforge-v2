/**
 * Loose stand-ins for the old Convex generated data-model types.
 *
 * The Docker backend has no Convex codegen, so there is no generated
 * data model anymore. IDs are opaque strings, and documents are records
 * with the usual `_id` / `_creationTime` fields. These definitions keep
 * the ~30 existing `Id<"projects">` / `Doc<"files">` annotations
 * typechecking without touching component logic. They are deliberately
 * loose: `Id` is just `string`, and `Doc` allows any field.
 */
export type Id<_TableName extends string = string> = string;

/**
 * A document is `any`: the old generated Doc types carried the exact
 * table fields, but a loose record does NOT satisfy a `{ path: string }`
 * parameter — TypeScript does not use index signatures to supply missing
 * properties. `any` keeps every existing field access and function call
 * typechecking without touching component logic.
 */
export type Doc<_TableName extends string = string> = any;
