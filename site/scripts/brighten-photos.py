"""Brighten the night-time photos of the salon (public/salon/interior-*.jpg).

The salon shot its new space after dark, so the pictures came out underexposed with a
yellow-green cast. This lifts the exposure the way a camera would have (gain in linear
light with a soft highlight roll-off, so lamps and LED strips don't blow out), pulls the
white walls part of the way back to neutral, cleans the noise that the lift brings up and
adds a touch of local contrast. Originals are read from a folder you pass in, so the
script can be re-run without stacking the effect.

  pip install opencv-python-headless numpy
  python3 scripts/brighten-photos.py <originals-dir> public/salon
"""
import sys, glob, os
import numpy as np, cv2

# target: mid-grey level (sRGB 0..1) the photo's median is lifted towards; wb: how far to neutralise the cast
DEFAULT = dict(target=0.50, wb=0.6, max_gain=7.0)
PER_FILE = {
    "interior-10.jpg": dict(target=0.20, wb=0.0, max_gain=2.2),  # shop front at night: keep it a night shot, just open it up
}

def to_lin(s): return np.where(s <= 0.04045, s / 12.92, ((s + 0.055) / 1.055) ** 2.4)
def to_srgb(l): return np.where(l <= 0.0031308, l * 12.92, 1.055 * np.clip(l, 0, None) ** (1 / 2.4) - 0.055)
def luma(l): return l @ np.array([0.2126, 0.7152, 0.0722])

def fix(bgr, target, wb, max_gain):
    bgr = cv2.fastNlMeansDenoisingColored(bgr, None, 4, 7, 5, 15)
    lin = to_lin(bgr[..., ::-1].astype(np.float64) / 255)
    y = luma(lin)
    # white balance from bright, low-colour areas (walls, ceiling, marble), applied partly
    if wb > 0:
        sat = (lin.max(-1) - lin.min(-1)) / (lin.max(-1) + 1e-6)
        m = (y > np.percentile(y, 55)) & (y < np.percentile(y, 97)) & (sat < 0.35)
        if m.sum() > 2000:
            ref = lin[m].mean(0); g = ref.mean() / ref
            lin = lin * (1 + wb * (g - 1)); y = luma(lin)
    # exposure: gain so the median lands on the target, highlights rolled off (extended Reinhard)
    gain = min(max_gain, max(1.0, to_lin(np.array(target)) / max(np.median(y), 1e-4)))
    white = max(gain * np.percentile(y, 99.7), 1.0)
    yg = y * gain
    yt = yg * (1 + yg / white ** 2) / (1 + yg)
    # re-normalise so the median really reaches the target after the roll-off
    k = to_lin(np.array(target)) / max(np.median(yt), 1e-4) if gain < max_gain else 1.0
    yt = np.clip(yt * min(k, 1.6), 0, 1)
    ratio = (yt / np.maximum(y, 1e-5))[..., None]
    out = np.clip(lin * ratio, 0, 1)
    # keep colour where channels clip, then a small saturation lift
    yo = luma(out)[..., None]
    out = np.clip(yo + (out - yo) * 1.06, 0, 1)
    # the lift exposes blotchy JPEG colour in the dark walls: smooth colour (not detail) in float, then a hint of grain
    lab = cv2.cvtColor(np.clip(to_srgb(out), 0, 1).astype(np.float32)[..., ::-1], cv2.COLOR_BGR2LAB)
    L, a, b = cv2.split(lab)
    a = cv2.bilateralFilter(a, 0, 10, 14); b = cv2.bilateralFilter(b, 0, 10, 14)
    L = cv2.bilateralFilter(L, 0, 3.5, 6)
    # gentle local contrast on lightness only
    L8 = np.clip(L * 2.55, 0, 255).astype(np.uint8)
    cl = cv2.createCLAHE(clipLimit=1.6, tileGridSize=(6, 6)).apply(L8).astype(np.float32) / 2.55
    L = L + 0.3 * (cv2.GaussianBlur(cl, (0, 0), 3) - cv2.GaussianBlur(L, (0, 0), 3))
    L = L + np.random.default_rng(7).normal(0, 0.45, L.shape).astype(np.float32)
    bgr = cv2.cvtColor(cv2.merge([np.clip(L, 0, 100), a, b]), cv2.COLOR_LAB2BGR)
    return (np.clip(bgr, 0, 1) * 255 + 0.5).astype(np.uint8)

if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    if os.path.realpath(src) == os.path.realpath(dst):
        sys.exit("The originals folder and the output folder must be different, or the effect stacks on each run.")
    os.makedirs(dst, exist_ok=True)
    for f in sorted(glob.glob(os.path.join(src, "interior-*.jpg"))):
        name = os.path.basename(f)
        out = fix(cv2.imread(f), **{**DEFAULT, **PER_FILE.get(name, {})})
        if not cv2.imwrite(os.path.join(dst, name), out, [cv2.IMWRITE_JPEG_QUALITY, 90]):
            sys.exit(f"Could not write {name}")
        print(name, "ok")
