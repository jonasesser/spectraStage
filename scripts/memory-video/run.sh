#!/bin/bash
# keeps one render worker going until its range is done
a=$1; b=$2; log=$3
for i in $(seq 1 20); do
  node /home/claude/memvid/render.mjs /tmp/ssdata/setup.json /tmp/f4k $a $b 3840 1 >> $log 2>&1 && grep -q "^done $a" $log && exit 0
  sleep 5
done
