# Cafe scene

The pictures and clips on the cafe design are our own: a small path tracer (`index.html`, WebGL2)
draws an invented coffee bar. No stock footage. Needs Chrome, ffmpeg and a graphics card.

    node render.mjs hero 0 1280 720 96 144      # name, shot, width, height, samples, frames
    node render.mjs pour 1 720 900 72 96
    node render.mjs latte 2 1200 1200 256 144 0 1     # last two: first frame, end frame
    node render.mjs matcha 3 1200 1000 256 144 30 31
    node render.mjs shelves 4 1600 1000 256 144 0 1
    node render.mjs window 5 1200 1400 256 144 0 1
    sh encode.sh

The hero takes about 15 minutes on an RTX 3050. Always give the last two numbers for a still, or it
renders the whole clip. `out/` and `prof*/` are ignored by git.
