export function shouldShowImportGuide(input: { dismissed: boolean; blobCount: number; publicAssets: boolean }): boolean {
  return !input.dismissed && input.blobCount === 0 && !input.publicAssets;
}
