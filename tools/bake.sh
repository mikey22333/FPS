# run after any change to buildings, trees or terrain: walk graph, corner shading of buildings and ground
cd "$(dirname "$0")/.." && node tools/bake.mjs nav && node tools/bake.mjs ao && node tools/bake.mjs gao && node tools/bake.mjs roof && python3 - <<'PY'
import cv2; a=cv2.imread('/tmp/gao.pgm',0); a=cv2.GaussianBlur(a,(0,0),.7); cv2.imwrite('assets/gao.jpg',a,[cv2.IMWRITE_JPEG_QUALITY,88]); print('gao.jpg',a.shape,a.mean())
PY
