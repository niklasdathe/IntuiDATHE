"""Geometry references from the IntuiLATHE machine and the SolidCraft pawn sketch."""
import unittest

from video.assets.design_scan import scan_pose


class MountedScan(unittest.TestCase):
    def test_slide_keeps_head_at_design_offset(self):
        # mechanics/design/concept.py BEAM_D, mechanics/params/components.yaml chuck
        face = 55 + 19.5 + 50
        samples = [scan_pose(i / 159, face, 42, -109) for i in range(160)]
        for beam, slide, power in samples:
            self.assertAlmostEqual(slide - beam, 109)
            self.assertTrue(0 <= power <= 1)
        self.assertEqual(samples[0][2], 0)
        self.assertAlmostEqual(samples[-1][2], 0)
        self.assertGreater(samples[0][0], face)
        self.assertAlmostEqual(samples[-1][0], face - 42)
        self.assertTrue(all(a[0] >= b[0] for a, b in zip(samples, samples[1:])))
        # Cover the head, neck and base before the light fades.
        for z in (-6, -15, -38):
            self.assertTrue(any(abs(beam - face - z) < .5 and power == 1
                                for beam, _, power in samples))
