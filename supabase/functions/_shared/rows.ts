// The service client has no database types, so the rows a function or table sends back are read
// here column by column. A column of another type than the database declares throws.
import { objectOf } from "./callsling-api.ts";

export type Row = Record<string, unknown>;

export function rowsOf(data: unknown): Row[] {
  if (data === null) return [];
  if (!Array.isArray(data)) throw new Error("The database sent something other than rows");
  return data.map((each: unknown) => {
    const row = objectOf(each);
    if (row === null) throw new Error("The database sent a row that isn't an object");
    return row;
  });
}

export function firstRowOf(data: unknown): Row | null {
  return rowsOf(data)[0] ?? null;
}

export function textIn(row: Row, column: string): string {
  const value = row[column];
  if (typeof value !== "string") throw unexpected(column, value);
  return value;
}

export function textOrNullIn(row: Row, column: string): string | null {
  const value = row[column];
  if (value !== null && typeof value !== "string") throw unexpected(column, value);
  return value;
}

export function numberIn(row: Row, column: string): number {
  const value = row[column];
  if (typeof value !== "number") throw unexpected(column, value);
  return value;
}

export function booleanIn(row: Row, column: string): boolean {
  const value = row[column];
  if (typeof value !== "boolean") throw unexpected(column, value);
  return value;
}

function unexpected(column: string, value: unknown): Error {
  return new Error(`The database sent ${column} as ${value === null ? "null" : typeof value}`);
}
