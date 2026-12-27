/**
 * Local runtime: document types.
 * Documents are stored as plain JSON objects; ids are `table:sequence` strings.
 */
export type Id<TableName extends string = string> = string & {
  __tableName?: TableName;
};

export type Doc<TableName extends string = string> = {
  _id: Id<TableName>;
  _creationTime: number;
  [key: string]: any;
};

export type TableNames = string;

export type DataModel = Record<string, any>;
