import { deleteField } from "firebase/firestore";

// Firestore rejects a write that holds an undefined value, such as a gender nobody chose.

/** For a new document: leaves the empty fields out. */
export function omitUndefined<T extends object>(data: T): Partial<T> {
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/** For an update: removes the field, so clearing a value really clears it. */
export function clearUndefined(data: object) {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v === undefined ? deleteField() : v]));
}
