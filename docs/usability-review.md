# Usability review, 27 December 2026

The question: how close are IntuiCAM and IntuiGUI to "upload a part, get a finished part"?
Looked at while clicking both programs through for the film (#41), at 1440 × 810. One reviewer
and no test persons, so it does not replace IntuiGUI #206 (three people who have never seen it).

What already works well: a STEP file is planned completely without a single setting, the plan is
checked against the simulation before it is released, and IntuiGUI highlights exactly one next
button from emergency stop to homed.

The largest gaps are at the hand-overs: between the two programs, and after the last cut.

## Breaks the promise of part in, part out

- [IntuiCAM #676](https://github.com/niklasdathe/IntuiCAM/issues/676): Send the job straight to the lathe
- [IntuiGUI #218](https://github.com/niklasdathe/IntuiGUI/issues/218): Always show the next step: after homing and after a finished part
- [IntuiCAM #671](https://github.com/niklasdathe/IntuiCAM/issues/671): Say in one line whether the part can be made, and offer the fix
- [IntuiCAM #673](https://github.com/niklasdathe/IntuiCAM/issues/673): Start with the tools that belong to the chosen machine
- [IntuiCAM #672](https://github.com/niklasdathe/IntuiCAM/issues/672): Cut more gently by itself when the chuck cannot hold the part
- [IntuiCAM #681](https://github.com/niklasdathe/IntuiCAM/issues/681): Inside thread in a stepped blind bore is refused: rapid through material
- [IntuiCAM #675](https://github.com/niklasdathe/IntuiCAM/issues/675): Suggest the threads a part probably has

## Makes people stop and think

- [IntuiCAM #680](https://github.com/niklasdathe/IntuiCAM/issues/680): When a plan is refused, say what to change
- [IntuiCAM #674](https://github.com/niklasdathe/IntuiCAM/issues/674): Show only the few settings a part needs, the rest under Expert
- [IntuiCAM #682](https://github.com/niklasdathe/IntuiCAM/issues/682): First start opens a sample instead of asking for a part
- [IntuiCAM #678](https://github.com/niklasdathe/IntuiCAM/issues/678): Offer to measure before parting off without a hidden checkbox
- [IntuiGUI #221](https://github.com/niklasdathe/IntuiGUI/issues/221): Set the work zero on the program page for a G-code program too
- [IntuiGUI #223](https://github.com/niklasdathe/IntuiGUI/issues/223): Say what the notes from IntuiCAM mean before a start
- [IntuiCAM #679](https://github.com/niklasdathe/IntuiCAM/issues/679): Scan page: lead with good or not good
- [IntuiGUI #219](https://github.com/niklasdathe/IntuiGUI/issues/219): X− and the overrides are cut off at the bottom of the machine page

## Polish

- [IntuiGUI #220](https://github.com/niklasdathe/IntuiGUI/issues/220): Open the job by itself when there is only one, or the last one
- [IntuiGUI #222](https://github.com/niklasdathe/IntuiGUI/issues/222): Keep G-code and rarely used things out of the way
- [IntuiCAM #677](https://github.com/niklasdathe/IntuiCAM/issues/677): Two different times for the same program
- [IntuiCAM #684](https://github.com/niklasdathe/IntuiCAM/issues/684): A scan of another part is judged instead of being questioned
- [IntuiCAM #683](https://github.com/niklasdathe/IntuiCAM/issues/683): Toolpaths: a long tool name runs into the time in the picture's header

![IntuiCAM after a part was dropped](images/usability/cam-default.jpg)

![IntuiGUI after a program has ended](images/usability/gui-done.jpg)
