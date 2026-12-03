/** The quest page ships with the editor. An import never blocks the first open. */
export function shouldShowImportGuide(_input: { dismissed: boolean; blobCount: number; publicAssets: boolean }): boolean {
  return false;
}
