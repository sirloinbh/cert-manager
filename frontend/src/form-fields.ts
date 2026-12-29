// Shared by the forms.

// Empty number fields are "not decided" (null). Text that is not a number goes as it is so the server explains.
export function toNumber(value: string) {
  const text = value.trim();
  if (text === '') return null;
  const number = Number(text);
  return Number.isNaN(number) ? text : number;
}

/** Whether any field differs from what the form started with (#412). */
export const changed = <T extends object>(form: T, start: T) =>
  (Object.keys(form) as (keyof T)[]).some((key) => form[key] !== start[key]);
