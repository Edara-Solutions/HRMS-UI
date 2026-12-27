export interface LevelMove {
  levelPublicId: string;
  /** 1 is the most junior. */
  position: number;
}

export function moveLevel<T extends { publicId: string }>(
  levels: readonly T[],
  { levelPublicId, position }: LevelMove,
): readonly T[] {
  const moved = levels.find((level) => level.publicId === levelPublicId);
  if (!moved) return levels;
  const others = levels.filter((level) => level !== moved);
  return [...others.slice(0, position - 1), moved, ...others.slice(position - 1)];
}
