/** Deep copy of plain JSON-safe data (GameState contains only such data). */
export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
