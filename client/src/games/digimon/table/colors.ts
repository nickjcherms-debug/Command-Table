const COLOR_HEX: Record<string, string> = {
  Red: "#e5483d",
  Blue: "#2f8fe0",
  Yellow: "#f2c230",
  Green: "#2fae5c",
  Black: "#4b4f57",
  Purple: "#8e4fd1",
  White: "#d9dde3",
};

export function colorHex(color: string | undefined): string {
  return (color && COLOR_HEX[color]) || "#39ff88";
}
