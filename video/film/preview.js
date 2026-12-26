// The short cut uses the drawing and CAD alone, so omit the simulated measurement.
export function previewScenes(scenes) {
  const selected = scenes
    .filter(s => ['sketch', 'revolve', 'pawn', 'end'].includes(s.kind))
    .map(s => ({
      ...s, beats: 8,
      sub: s.kind === 'pawn' ? 'The same profile, now shown in brass.' : s.sub,
    }));
  selected.splice(2, 0, {
    id: 'curtain', kind: 'curtain', beats: 10, head: 'The shadow reveals the edge.',
    sub: 'IntuiSCAN reads the light that passes the brass.', tag: 'Optical path illustrated',
  });
  return selected;
}
