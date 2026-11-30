cd /c/Users/user/FantasyLive
for SZ in 1500x940 1280x720 1920x1080; do for TH in dark light; do for PART in a b; do
  if [ "$SZ" = 1500x940 ] && [ "$TH" = dark ] && [ "$PART" = a ]; then continue; fi
  echo "== $SZ $TH $PART"
  SZ=$SZ TH=$TH PART=$PART timeout 200 node_modules/electron/dist/electron.exe qa/harness/run.js --scenario=qa/harness/scenarios/r2-designer/capture.scenario.js --out=qa/shots/r2-designer --size=$SZ 2>&1 | grep -v "^qa/shots" | tail -8
done; done; done
echo ALLDONE
