#!/bin/bash
# 위키미디어 공용에서 받은 녹음을 잘라 src/client/sounds/*.mp3를 만든다.
# 사용: scripts/sounds.sh <받은 파일이 있는 폴더>
# 모두 PDsounds.org의 퍼블릭 도메인 녹음: Retractable_pen_clickin, Turning_a_page, Pencil_scratchings, Slow_starting_applause
set -e
in=$1; out=$(dirname "$0")/../src/client/sounds
cut() { # 이름 원본 시작 길이 끝흐림 [필터]
  local shape="${6:+$6,}afade=t=in:d=0.004,afade=t=out:st=$(awk "BEGIN{print $4-$5}"):d=$5" peak
  # 가장 큰 곳을 -2dB에 맞춘다.
  peak=$(ffmpeg -hide_banner -ss "$3" -t "$4" -i "$in/$2" -ac 1 -af "$shape,volumedetect" -f null - 2>&1 | sed -n 's/.*max_volume: \(.*\) dB/\1/p')
  ffmpeg -v error -y -ss "$3" -t "$4" -i "$in/$2" -ac 1 -ar 44100 -af "$shape,volume=$(awk "BEGIN{print -2-($peak)}")dB" -map_metadata -1 -b:a 64k "$out/$1.mp3"
}
cut tap Retractable_pen_clickin.ogg 4.02 0.14 0.05
cut tick Retractable_pen_clickin.ogg 4.92 0.10 0.05 highpass=f=900
cut turn Turning_a_page.ogg 0.75 1.60 0.3
cut pencil Pencil_scratchings.ogg 20 6 0.05 highpass=f=250
cut clap Slow_starting_applause.ogg 29.5 4.5 2
