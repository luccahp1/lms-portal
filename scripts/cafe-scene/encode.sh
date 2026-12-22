#!/bin/sh
# Turns rendered frames in out/ into the clips and pictures in public/template-media.
# Run from scripts/cafe-scene after render.mjs. Each clip is a seamless loop, so it is denoised
# with the loop repeated on both sides and the middle pass kept.
set -e
M=../../public/template-media
D="median=radius=1,atadenoise=0a=.12:0b=.2:1a=.12:1b=.2:2a=.12:2b=.2:s=9,hqdn3d=5:4:8:7"
clip() {
  ffmpeg -v error -y -framerate 24 -stream_loop 2 -i "out/$1_%04d.png" -vf "$D,trim=start_frame=$2:end_frame=$(($2 * 2)),setpts=PTS-STARTPTS" -an -c:v libx264 -preset slow -crf 26 -pix_fmt yuv420p -movflags +faststart "$M/cafe-$1.mp4"
  ffmpeg -v error -y -i "$M/cafe-$1.mp4" -frames:v 1 -q:v 4 "$M/cafe-$1.jpg"
}
still() { ffmpeg -v error -y -i "out/$1.png" -vf "median=radius=1,hqdn3d=3:2:5:4" -frames:v 1 -q:v 4 "$M/cafe-$2.jpg"; }
clip hero 144 & clip pour 96 & wait
still latte_0000 latte; still matcha_0030 matcha; still shelves_0000 shelves; still window_0000 window
