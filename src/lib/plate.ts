/** A licence plate as it is compared: upper-case, without spaces ("ab 123 cd" and "AB123CD" are the same plate). */
export const normalizePlate = (plate: string | null | undefined): string => (plate ?? "").replace(/\s+/g, "").toUpperCase();

/** The plate to write under a vehicle's name: none when the name already says it. */
export const plateBesides = (name: string, plate: string | null | undefined): string | null =>
  plate && !normalizePlate(name).includes(normalizePlate(plate)) ? plate : null;
