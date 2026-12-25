# Polarity icons

The game's polarity icons, downloaded from the
[official WARFRAME Wiki](https://wiki.warframe.com/w/Polarity). DE does not publish
these icons in PublicExport.

| File | Wiki page |
|---|---|
| `madurai.svg` | [File:Madurai Pol(xBlack).svg](https://wiki.warframe.com/w/File:Madurai_Pol(xBlack).svg) |
| `vazarin.svg` | [File:Vazarin Pol(xBlack).svg](https://wiki.warframe.com/w/File:Vazarin_Pol(xBlack).svg) |
| `naramon.svg` | [File:Naramon Pol(xBlack).svg](https://wiki.warframe.com/w/File:Naramon_Pol(xBlack).svg) |
| `zenurik.svg` | [File:Zenurik Pol(xBlack).svg](https://wiki.warframe.com/w/File:Zenurik_Pol(xBlack).svg) |
| `unairu.svg` | [File:Unairu Pol(xBlack).svg](https://wiki.warframe.com/w/File:Unairu_Pol(xBlack).svg) |
| `penjaga.svg` | [File:Penjaga Pol(xBlack).svg](https://wiki.warframe.com/w/File:Penjaga_Pol(xBlack).svg) |
| `umbra.svg` | [File:Umbra Pol(xBlack).svg](https://wiki.warframe.com/w/File:Umbra_Pol(xBlack).svg) |

**Rights:** they are game art, © Digital Extremes. The wiki publishes them as *fair use*,
not under the CC license of its text. The site uses them the same way as the official
item and mod images: a non-commercial fan project.

**Format:** monochrome SVG (black). The site paints the icon with the surrounding color
through `mask` (`.pol-img` class), and the file is never inserted into the DOM.

**To go back to the site's own drawings:** turn off `OFFICIAL_POLARITY_ICONS` in
`src/components/Icons.tsx`. The `universal` and `any` polarities have no file here and
always use the site's own drawing.

**To update:** download the files again from the pages above ("Original file" link),
keeping the same names.
