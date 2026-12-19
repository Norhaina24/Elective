import cv2
import numpy as np
import base64

from flask import Flask, request, jsonify, send_from_directory

app = Flask(__name__)

MAX_ROWS = 5
MIN_SHARE = 2.0


def name_color(h, s, v):

    if v < 0.08:
        return "Black"

    if s < 0.10:
        if v > 0.96:
            return "Pure White"
        if v > 0.90:
            return "Snow"
        if v > 0.80:
            return "Ivory"
        if v > 0.70:
            return "Silver"
        if v > 0.50:
            return "Light Gray"
        if v > 0.30:
            return "Gray"
        if v > 0.15:
            return "Dark Gray"
        return "Charcoal"

    if s < 0.20 and v > 0.90:
        return "Off White"

    # RED AND PINK
    if h >= 345 or h < 15:
        if v < 0.20:
            return "Black Cherry"
        if v < 0.35:
            return "Dark Burgundy"
        if v < 0.45:
            return "Burgundy"
        if v < 0.55:
            return "Maroon"
        if s < 0.35:
            return "Dusty Rose"
        if s < 0.50 and v > 0.70:
            return "Blush Pink"
        if s < 0.65:
            return "Rose"
        if v > 0.85:
            return "Bright Red"
        return "Red"

    # ORANGE AND BROWN
    if h < 45:
        if v < 0.25:
            return "Dark Chocolate"
        if v < 0.40:
            return "Espresso"
        if v < 0.55:
            return "Dark Brown"
        if v < 0.65 and s < 0.65:
            return "Chestnut"
        if v < 0.62:
            return "Brown"
        if s < 0.25:
            return "Tan"
        if s < 0.35:
            return "Beige"
        if h < 20:
            if v > 0.80:
                return "Salmon"
            return "Coral"
        if h < 27:
            return "Burnt Orange"
        if h < 34:
            if v > 0.80 and s < 0.65:
                return "Apricot"
            return "Orange"
        if h < 40:
            return "Amber"
        return "Peach" if s < 0.65 else "Tangerine"

    # YELLOW AND GOLD
    if h < 70:
        if v < 0.35:
            return "Dark Olive"
        if v < 0.55:
            return "Olive"
        if s < 0.25:
            return "Vanilla"
        if s < 0.40:
            return "Cream"
        if h < 52:
            return "Gold" if v > 0.65 else "Ochre"
        if h < 58:
            return "Mustard"
        if h < 64:
            return "Golden Yellow"
        if s < 0.55:
            return "Pastel Yellow"
        return "Yellow"

    # LIME AND YELLOW GREEN
    if h < 100:
        if v < 0.30:
            return "Dark Olive Green"
        if h < 78:
            return "Chartreuse"
        if h < 88:
            return "Lime"
        return "Yellow Green" if s > 0.45 else "Pistachio"

    # GREEN SHADES
    if h < 160:
        if v < 0.20:
            return "Deep Forest Green"
        if v < 0.35:
            return "Forest Green"
        if h < 115:
            return "Lime Green"
        if h < 130:
            return "Leaf Green"
        if h < 140:
            if s < 0.35:
                return "Sage"
            return "Emerald"
        if h < 150:
            if v > 0.80 and s < 0.55:
                return "Mint"
            return "Jade"
        if s < 0.35:
            return "Seafoam"
        return "Green"

    # TEAL AND TURQUOISE
    if h < 190:
        if v < 0.30:
            return "Dark Teal"
        if s < 0.25:
            return "Pale Aqua"
        if h < 175:
            return "Turquoise"
        if s > 0.65:
            return "Aquamarine"
        return "Teal"

    # CYAN AND LIGHT BLUE
    if h < 215:
        if v < 0.30:
            return "Deep Cyan"
        if s < 0.30:
            return "Ice Blue"
        if v > 0.80:
            return "Sky Blue"
        if h < 202:
            return "Cyan"
        return "Cerulean"

    # BLUE SHADES
    if h < 255:
        if v < 0.18:
            return "Midnight Blue"
        if v < 0.30:
            return "Deep Navy"
        if v < 0.45:
            return "Navy Blue"
        if s < 0.25:
            return "Powder Blue"
        if h < 225:
            return "Azure"
        if h < 235:
            return "Royal Blue"
        if h < 245:
            return "Cobalt Blue"
        return "Blue" if s > 0.40 else "Periwinkle"

    # INDIGO AND PURPLE
    if h < 285:
        if v < 0.20:
            return "Dark Indigo"
        if v < 0.35:
            return "Deep Purple"
        if s < 0.25:
            return "Lavender Gray"
        if s < 0.40 and v > 0.70:
            return "Lavender"
        if h < 270:
            return "Indigo"
        if h < 280:
            return "Violet"
        return "Purple"

    # VIOLET, MAGENTA AND ORCHID
    if h < 330:
        if v < 0.25:
            return "Dark Plum"
        if v < 0.40:
            return "Plum"
        if s < 0.25:
            return "Mauve"
        if h < 300:
            return "Orchid"
        if h < 310:
            return "Amethyst"
        if h < 320:
            return "Fuchsia"
        if s < 0.50:
            return "Pink"
        return "Magenta"

    # ROSE AND HOT PINK
    if v < 0.30:
        return "Dark Raspberry"
    if v < 0.45:
        return "Raspberry"
    if s < 0.35:
        return "Dusty Pink"
    if s < 0.55:
        return "Rose Pink"
    if v > 0.80:
        return "Hot Pink"
    return "Deep Pink"


def primary_mix(r, g, b):

    if max(r, g, b) < 40:
        return "no light", "No light (black)"

    total = float(r + g + b)

    pr = r / total * 100
    pg = g / total * 100
    pb = b / total * 100

    top = max(r, g, b)
    parts = []

    if r >= top * 0.6:
        parts.append("Red")

    if g >= top * 0.6:
        parts.append("Green")

    if b >= top * 0.6:
        parts.append("Blue")

    made = " + ".join(parts)

    if len(parts) == 3:
        made += " (equal = neutral)"

    return f"R{pr:.0f}% G{pg:.0f}% B{pb:.0f}%", made


# =========================================
# NEW: OBJECT ISOLATION USING OPENCV GRABCUT
# =========================================

def isolate_object(image):

    height, width = image.shape[:2]

    mask = np.zeros(
        (height, width),
        np.uint8
    )

    bg_model = np.zeros(
        (1, 65),
        np.float64
    )

    fg_model = np.zeros(
        (1, 65),
        np.float64
    )

    # The main object should be near the center.
    # This rectangle is the area where the object
    # is expected to be located.

    x = int(width * 0.15)
    y = int(height * 0.10)

    rect_width = int(width * 0.70)
    rect_height = int(height * 0.80)

    rect = (
        x,
        y,
        rect_width,
        rect_height
    )

    cv2.grabCut(
        image,
        mask,
        rect,
        bg_model,
        fg_model,
        5,
        cv2.GC_INIT_WITH_RECT
    )

    # Keep definite foreground and probable foreground
    foreground_mask = np.where(
        (mask == cv2.GC_FGD) |
        (mask == cv2.GC_PR_FGD),
        255,
        0
    ).astype(np.uint8)

    # Remove tiny noise
    kernel = np.ones(
        (5, 5),
        np.uint8
    )

    foreground_mask = cv2.morphologyEx(
        foreground_mask,
        cv2.MORPH_OPEN,
        kernel
    )

    # Fill small gaps
    foreground_mask = cv2.morphologyEx(
        foreground_mask,
        cv2.MORPH_CLOSE,
        kernel
    )

    return foreground_mask


# =========================================
# UPDATED: ANALYZE OBJECT PIXELS ONLY
# =========================================

def analyze_image(image):

    # Separate object from background
    object_mask = isolate_object(image)

    # Resize image for faster analysis
    small = cv2.resize(
        image,
        (64, 48),
        interpolation=cv2.INTER_AREA
    )

    # Resize mask using nearest neighbor
    small_mask = cv2.resize(
        object_mask,
        (64, 48),
        interpolation=cv2.INTER_NEAREST
    )

    hsv = cv2.cvtColor(
        small,
        cv2.COLOR_BGR2HSV
    )

    counts = {}
    sums = {}
    total = 0

    # Only process pixels belonging to the object
    for y in range(small.shape[0]):
        for x in range(small.shape[1]):

            # Ignore background pixels
            if small_mask[y, x] == 0:
                continue

            h = hsv[y, x, 0] * 2.0
            s = hsv[y, x, 1] / 255.0
            v = hsv[y, x, 2] / 255.0

            name = name_color(
                h,
                s,
                v
            )

            counts[name] = counts.get(
                name,
                0
            ) + 1

            if name not in sums:
                sums[name] = np.zeros(3)

            sums[name] += small[y, x]

            total += 1

    if total == 0:
        return [{
            "name": "No object detected",
            "percentage": 0,
            "rgb": [0, 0, 0],
            "mix": "No color",
            "made": "Try another background"
        }]

    # Sort detected colors by frequency
    ranked = sorted(
        counts.items(),
        key=lambda item: item[1],
        reverse=True
    )

    # Keep only colors above the minimum percentage
    shown = [
        (name, count)
        for name, count in ranked
        if count / total * 100 >= MIN_SHARE
    ][:MAX_ROWS]

    if not shown:
        shown = ranked[:1]

    results = []

    for name, count in shown:

        # Percentage is based on the object only
        percentage = count / total * 100

        avg_bgr = sums[name] / count

        b, g, r = [
            int(value)
            for value in avg_bgr
        ]

        pct_text, made = primary_mix(
            r,
            g,
            b
        )

        results.append({
            "name": name,
            "percentage": round(percentage, 1),
            "rgb": [r, g, b],
            "mix": pct_text,
            "made": made
        })

    return results


# =========================================
# ORIGINAL FLASK ROUTES
# =========================================

@app.route("/")
def home():
    return send_from_directory(
        ".",
        "index.html"
    )


@app.route("/style.css")
def style():
    return send_from_directory(
        ".",
        "style.css"
    )


@app.route("/script.js")
def script():
    return send_from_directory(
        ".",
        "script.js"
    )


@app.route("/analyze", methods=["POST"])
def analyze():

    try:
        data = request.get_json()

        if not data or "image" not in data:
            return jsonify({
                "error": "No image received"
            }), 400

        image_data = data["image"].split(
            ",",
            1
        )[-1]

        decoded = base64.b64decode(
            image_data
        )

        array = np.frombuffer(
            decoded,
            dtype=np.uint8
        )

        image = cv2.imdecode(
            array,
            cv2.IMREAD_COLOR
        )

        if image is None:
            return jsonify({
                "error": "Invalid image"
            }), 400

        results = analyze_image(image)

        return jsonify({
            "success": True,
            "colors": results
        })

    except Exception:

        app.logger.exception(
            "Analysis error"
        )

        return jsonify({
            "success": False,
            "error": "Image analysis failed"
        }), 500


if __name__ == "__main__":

    print("Color Wheel Analyzer is running!")
    print("Open http://127.0.0.1:5000")

    app.run(
        host="0.0.0.0",
        port=5000,
        debug=False
    )