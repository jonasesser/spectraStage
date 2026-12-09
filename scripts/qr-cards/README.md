# Printable QR cards

A4 sheet with 20 cut-out cards (4 x 5, 46 x 54 mm, crop marks, 2 mm bleed), "Send your wishes",
in the winter theme's look (night blue and gold, Cormorant Garamond + Montserrat). The QR code is
23 mm, error correction Q, with a 4-module quiet zone.

    cd scripts/qr-cards && npm i --no-save qrcode @fontsource/cormorant-garamond @fontsource/montserrat
    NODE_PATH=$(npm root -g) QR_URL=https://meet.dpworld.com/wishes node build.mjs out

Writes a dark (night blue) and a light (cream, toner-saving) PDF. VARIANTS=dark limits it to one.
Print at 100 % ("actual size"), not "fit to page", so the crop marks stay on the paper.

## Modern styles

`MODERN=verlauf,blau,gold,hell` (default: all four) also writes `QR-Karten-modern-<style>-A4.pdf`: round dots,
rounded finder eyes, a colour gradient across the code and an emblem in the middle (error correction H,
version 4, 25 mm). `LOGO=path/to/logo.svg|png` puts a logo into the middle instead of the gold star;
the gradient colours are in `STYLES` in build.mjs.
