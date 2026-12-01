#!/bin/sh
# Brote – Cómo se optimizaron los medios de A y B al unificar (requiere ffmpeg e ImageMagick o Pillow).
# Fotos: lado mayor de 1200 px, JPEG calidad 80 progresivo (A pesaba 18 MB y B 7.7 MB; ahora 2.6 MB en total).
# Videos: 1280 px de ancho, H.264 con -preset veryfast (A: 28 MB → 1.3 MB; B: 6.4 MB → 0.8 MB).
# Uso: sh herramientas/optimizar-medios.sh entrada.mp4 public/media/salida.mp4
set -e
[ $# -eq 2 ] || { echo "Uso: $0 entrada.mp4 salida.mp4"; exit 1; }
ffmpeg -y -i "$1" -vf "scale=1280:-2" -c:v libx264 -preset veryfast -crf 26 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 96k "$2"
ffmpeg -y -ss 4 -i "$2" -frames:v 1 -q:v 4 "${2%.mp4}-poster.jpg"
echo "Listo: $2 (recuerda agregarlo a PRECARGA_MEDIOS en public/sw.js y subir VERSION)"
