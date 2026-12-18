export default function qrcode(
  version: number,
  level: string,
): {
  addData(text: string): void;
  make(): void;
  createSvgTag(options: Record<string, unknown>): string;
};
