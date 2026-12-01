/** Browser-safe URL for a stored evidence image or frame. Seeded sample illustrations live in /public/samples. */
export function evidencePath(fileName: string): string {
  return fileName.startsWith("samples/") ? `/${fileName}` : `/api/media/${fileName}`;
}

export function isSampleImage(fileName: string | null | undefined): boolean {
  return Boolean(fileName?.startsWith("samples/"));
}
