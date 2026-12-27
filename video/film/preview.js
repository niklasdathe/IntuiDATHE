// The short cut uses the pawn's drawing and CAD alone, so omit the simulated measurement.
export function previewScenes(scenes) {
  return [
    { id: 'idea', kind: 'sketch', beats: 8, head: 'A brass chess pawn' },
    { id: 'cad', kind: 'revolve', beats: 8, head: 'Revolve the profile.', sub: 'One full turn creates the solid. Export it as a STEP file.' },
    { id: 'curtain', kind: 'curtain', beats: 10, head: 'The shadow reveals the edge.', sub: 'IntuiSCAN reads the light that passes the brass.', tag: 'Optical path illustrated' },
    { id: 'pawn', kind: 'pawn', beats: 8, head: 'From idea to part.', sub: 'The same profile, now shown in brass.', tag: 'Render' },
    { ...scenes.find(s => s.kind === 'end'), beats: 8 },
  ];
}
