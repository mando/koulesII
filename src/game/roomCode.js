// Room codes leave out letters and digits that look alike.
export const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

/** The room code in something typed or pasted, or "" if there is none. */
export function readCode(text) {
  const code = String(text ?? "").split("#room=").at(-1).toUpperCase().replace(/[\s-]/g, "");
  return code.length === CODE_LENGTH && [...code].every((letter) => CODE_LETTERS.includes(letter)) ? code : "";
}
