#!/bin/bash
# 위키미디어 공용에서 받은 녹음을 잘라 src/client/sounds/*.mp3를 만든다.
# 사용: scripts/sounds.sh <받은 파일이 있는 폴더>
# 원본은 https://commons.wikimedia.org/wiki/File:<아래 파일 이름> 에 있다.
# 모두 PDsounds.org에서 온 퍼블릭 도메인 녹음이다.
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
cut pop Mouth_pop.ogg 1.04 0.2 0.08
cut bell Old_school_bell_1.ogg 5.9 2.2 0.9 highpass=f=300
cut clock Alarm_clock_ticking.ogg 2.4 4 0.02 highpass=f=300
cut knock Knocking_on_wood_or_door.ogg 4.38 0.9 0.2
cut tear Tearing_off_small_strip.ogg 0.24 1.2 0.2 highpass=f=200
cut magic Magical_appearance.ogg 0 1.05 0.2
cut buzz Rubber_squeaking.ogg 8.8 0.75 0.2
