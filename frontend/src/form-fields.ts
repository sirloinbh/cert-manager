// Shared by the goal and attempt forms.

// Empty number fields are "not decided" (null). Text that is not a number goes as it is so the server explains.
export function toNumber(value: string) {
  const text = value.trim();
  if (text === '') return null;
  const number = Number(text);
  return Number.isNaN(number) ? text : number;
}
