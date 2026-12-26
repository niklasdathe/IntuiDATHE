"""One sweep, in millimetres from the face. The spindle is stopped during the scan."""


def smooth(t):
    t = min(1, max(0, t))
    return t * t * (3 - 2 * t)


def scan_pose(t, face, length, beam_offset):
    """Beam Z, carriage Z and illumination for a normalized scene time."""
    clearance = 7
    z = face + clearance - (length + clearance) * smooth((t - 0.24) / 0.71)
    power = smooth((t - 0.12) / 0.12) * (1 - smooth((t - 0.94) / 0.06))
    return z, z - beam_offset, power
