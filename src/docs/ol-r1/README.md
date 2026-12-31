# OL-R1: 7-Course Renaissance Lute

**This is the official OL-R1 design** (preset R7): 7 courses, 596 mm string length.

![R7 from the front and back](images/assembled.png)

## Status: experimental

| Version | Printed | Strung |
|---|---|---|
| [Fusion original](original-fusion/) | Yes | Yes, one lute. It has held string tension for a few months |
| FreeCAD version (`cad/`, `printable/`) | Not yet | Not yet |

**Recommended print for now: the [Fusion original](original-fusion/printable/).** The plan
is to move to the FreeCAD version, which we expect to be similar. In CAD, its parts match
the Fusion STLs to within about 0.25 mm, except for spots on the pegbox that differ by up
to about 0.7 mm. That is a shape comparison, not a strength test.

Both versions are experimental. The one Fusion lute hasn't deformed so far, with periodic
tune-ups, but we don't know yet how it holds up long term.

## Files

- [`original-fusion/`](original-fusion/): the original Fusion 360 file and its STLs
- [`cad/`](cad/): the FreeCAD model
- [`printable/bed-305/`](printable/bed-305/): STLs from the FreeCAD model. The largest part
  needs a bed of about 300 × 300 mm.
- [`documentation/`](documentation/): build guide, hardware and materials. It uses the Fusion
  part names.
- [`print-settings/`](print-settings/): tested printer and part sizes, for the Fusion original

Use parts from one version only. Mixing Fusion and FreeCAD parts has not been tried.

A lute is under significant string tension: build and use it at your own risk. Build
reports are welcome.
