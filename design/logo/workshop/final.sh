S=$(pwd -W); mkdir -p final
r(){ node shot.mjs "file:///$S/i.html?c=$1&w=$2&h=$3&s=400&t=$4&e=0.85" final/$1.png $2 $3 2>&1 | grep "samples\|ERR" ; }
r A 1000 574 150; r B 1000 627 150; r D 1000 565 150; r C 840 772 150; r I3 512 512 300; r I2 512 512 300
