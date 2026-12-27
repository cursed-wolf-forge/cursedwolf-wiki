export type EditTarget =
  | { kind: 'page'; path: string }
  | { kind: 'new'; draftId: string; parent: string };

export function toTargetKey(target: EditTarget): string {
  return target.kind === 'page' ? `page:${target.path}` : `new:${target.draftId}`;
}

export function toDraftQuery(target: EditTarget): { path: string } | { draftId: string } {
  return target.kind === 'page' ? { path: target.path } : { draftId: target.draftId };
}
