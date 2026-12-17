export function wordQuality(
  model: { classes?: string[]; metrics?: { confusionMatrix?: number[][] } } | null,
) {
  const rows = model?.metrics?.confusionMatrix;
  return new Map(
    (model?.classes || []).flatMap((word, index) => {
      const row = rows?.[index];
      if (!row) return [];
      const samples = row.reduce((a, b) => a + b, 0);
      if (!samples) return [];
      const correct = row[index] || 0;
      return [[word, { samples, correct, accuracy: correct / samples }] as const];
    }),
  );
}
