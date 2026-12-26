// The short cut uses the drawing and CAD alone, so omit the simulated measurement.
export function previewScenes(scenes) {
  return scenes
    .filter(s => ['sketch', 'revolve', 'pawn', 'end'].includes(s.kind))
    .map(s => ({
      ...s, beats: 8,
      sub: s.kind === 'pawn' ? 'The same profile, now shown in brass.' : s.sub,
    }));
}
