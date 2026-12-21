(function () {

    const view = document.getElementById("view");

    const ctx = view.getContext("2d", {
        willReadFrequently: true
    });

    const msg = document.getElementById("msg");
    const listEl = document.getElementById("list");

    const video = document.createElement("video");

    video.setAttribute("playsinline", "");
    video.muted = true;

    let stream = null;
    let facing = "environment";
    let source = null;
    let raf = 0;
    let lastAnalysis = 0;
    let photoImg = null;

    // Scanning area: center 65% width and 65% height
    const ROI_WIDTH = 0.65;
    const ROI_HEIGHT = 0.65;

    const MAX_COLORS = 8;
    const MIN_SHARE = 1.5;

    // Object detection thresholds (tuned for typical classroom objects)
    const BG_SAMPLE_MARGIN = 8;      // pixels from ROI edge used as background samples
    const COLOR_DIST_THRESH = 45;    // Euclidean distance in RGB to separate object from bg
    const MIN_OBJECT_PIXELS = 80;    // ignore tiny noise blobs

    function setMsg(text) {
        msg.style.display = text ? "flex" : "none";
        msg.textContent = text || "";
    }

    function stopCamera() {

        if (stream) {

            stream.getTracks().forEach(track => {
                track.stop();
            });

            stream = null;
        }

        cancelAnimationFrame(raf);
    }

    async function startCamera() {

        stopCamera();

        photoImg = null;

        if (
            !navigator.mediaDevices ||
            !navigator.mediaDevices.getUserMedia
        ) {

            setMsg(
                "Camera unavailable. Open this site in Chrome or upload a photo."
            );

            return;
        }

        try {

            stream = await navigator.mediaDevices.getUserMedia({

                video: {
                    facingMode: {
                        ideal: facing
                    },

                    width: {
                        ideal: 1280
                    },

                    height: {
                        ideal: 720
                    }
                },

                audio: false

            });

            video.srcObject = stream;

            await video.play();

            source = "video";

            setMsg("");

            loop();

        } catch (error) {

            setMsg(
                "Camera permission blocked. Allow camera access in browser settings."
            );

        }
    }

    function rgb2hsv(r, g, b) {

        r /= 255;
        g /= 255;
        b /= 255;

        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);

        const d = mx - mn;

        let h = 0;

        if (d) {

            if (mx === r) {
                h = ((g - b) / d) % 6;
            }

            else if (mx === g) {
                h = (b - r) / d + 2;
            }

            else {
                h = (r - g) / d + 4;
            }

            h *= 60;

            if (h < 0) {
                h += 360;
            }
        }

        return {
            h: h,
            s: mx ? d / mx : 0,
            v: mx
        };
    }

    function nameColor(h, s, v) {

        if (v < 0.16) {
            return "Black";
        }

        if (s < 0.13) {
            return v > 0.85 ? "White" : "Gray";
        }

        if (h >= 345 || h < 15) {
            return v < 0.45 ? "Maroon" : "Red";
        }

        if (h < 45) {

            if (v < 0.62) {
                return "Brown";
            }

            if (s < 0.5 && v > 0.8) {
                return "Peach";
            }

            return "Orange";
        }

        if (h < 70) {

            if (v < 0.6) {
                return "Olive";
            }

            return s < 0.45 && v > 0.8
                ? "Cream"
                : "Yellow";
        }

        if (h < 100) {
            return v < 0.5 ? "Olive" : "Lime";
        }

        if (h < 160) {
            return v < 0.4 ? "Dark Green" : "Green";
        }

        if (h < 190) {
            return "Teal";
        }

        if (h < 215) {
            return s < 0.5 && v > 0.7
                ? "Light Blue"
                : "Cyan";
        }

        if (h < 255) {

            return v < 0.45
                ? "Navy"
                : (
                    s < 0.5 && v > 0.7
                    ? "Light Blue"
                    : "Blue"
                );
        }

        if (h < 285) {
            return s < 0.5 && v > 0.7
                ? "Lavender"
                : "Purple";
        }

        if (h < 330) {
            return s < 0.5 && v > 0.7
                ? "Pink"
                : "Magenta";
        }

        return s < 0.6 && v > 0.7
            ? "Pink"
            : "Rose";
    }

    function primaryMix(r, g, b) {

        const total = r + g + b;

        if (total < 1) {

            return {
                pct: "R0% G0% B0%",
                made: "Black"
            };
        }

        return {

            pct:
                `Red ${Math.round(r / total * 100)}% · ` +
                `Green ${Math.round(g / total * 100)}% · ` +
                `Blue ${Math.round(b / total * 100)}%`,

            made: "RGB color composition"
        };
    }

    // Simple object detection: sample background from ROI border,
    // keep only pixels that differ significantly from background.
    function detectObjectMask(imageData, roiX, roiY, roiW, roiH) {

        const data = imageData.data;
        const w = imageData.width;
        const h = imageData.height;

        // Collect background samples from the border of the ROI
        let bgR = 0, bgG = 0, bgB = 0, bgCount = 0;

        const sampleBorder = (x, y) => {
            const i = (y * w + x) * 4;
            bgR += data[i];
            bgG += data[i + 1];
            bgB += data[i + 2];
            bgCount++;
        };

        // Top & bottom borders
        for (let x = roiX; x < roiX + roiW; x += 2) {
            for (let m = 0; m < BG_SAMPLE_MARGIN; m++) {
                sampleBorder(x, roiY + m);
                sampleBorder(x, roiY + roiH - 1 - m);
            }
        }

        // Left & right borders
        for (let y = roiY; y < roiY + roiH; y += 2) {
            for (let m = 0; m < BG_SAMPLE_MARGIN; m++) {
                sampleBorder(roiX + m, y);
                sampleBorder(roiX + roiW - 1 - m, y);
            }
        }

        if (bgCount < 10) {
            return null; // fallback – analyze whole ROI
        }

        bgR /= bgCount;
        bgG /= bgCount;
        bgB /= bgCount;

        // Build binary mask of object pixels
        const mask = new Uint8Array(roiW * roiH);
        let objectPixels = 0;

        for (let y = 0; y < roiH; y++) {
            for (let x = 0; x < roiW; x++) {

                const sx = roiX + x;
                const sy = roiY + y;
                const i = (sy * w + sx) * 4;

                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];

                const dist = Math.sqrt(
                    (r - bgR) * (r - bgR) +
                    (g - bgG) * (g - bgG) +
                    (b - bgB) * (b - bgB)
                );

                if (dist > COLOR_DIST_THRESH) {
                    mask[y * roiW + x] = 1;
                    objectPixels++;
                }
            }
        }

        if (objectPixels < MIN_OBJECT_PIXELS) {
            return null; // too little object – fall back
        }

        return mask;
    }

    // Analyze only the detected object inside the center scan area
    function analyze() {

        const w = view.width;
        const h = view.height;

        const roiW = Math.floor(w * ROI_WIDTH);
        const roiH = Math.floor(h * ROI_HEIGHT);
        const roiX = Math.floor((w - roiW) / 2);
        const roiY = Math.floor((h - roiH) / 2);

        const imageData = ctx.getImageData(0, 0, w, h);
        const data = imageData.data;

        // Object detection mask
        const mask = detectObjectMask(imageData, roiX, roiY, roiW, roiH);

        // Color histogram (quantized)
        const buckets = new Map();
        let total = 0;

        for (let y = 0; y < roiH; y++) {
            for (let x = 0; x < roiW; x++) {

                // Skip background pixels when we have a mask
                if (mask && !mask[y * roiW + x]) continue;

                const sx = roiX + x;
                const sy = roiY + y;
                const i = (sy * w + sx) * 4;

                const r = data[i];
                const g = data[i + 1];
                const b = data[i + 2];

                // Quantize to reduce noise
                const qr = Math.round(r / 16) * 16;
                const qg = Math.round(g / 16) * 16;
                const qb = Math.round(b / 16) * 16;

                const key = `\( {qr}, \){qg},${qb}`;

                if (!buckets.has(key)) {
                    buckets.set(key, { r: qr, g: qg, b: qb, count: 0 });
                }

                buckets.get(key).count++;
                total++;
            }
        }

        if (total < 30) {
            listEl.innerHTML = `
                <div class="mix">
                    No clear object detected inside the green box.
                    Move the object closer or improve lighting.
                </div>`;
            return;
        }

        // Convert to array and sort by dominance
        const colors = Array.from(buckets.values())
            .map(c => {

                const share = (c.count / total) * 100;
                const hsv = rgb2hsv(c.r, c.g, c.b);
                const name = nameColor(hsv.h, hsv.s, hsv.v);
                const mix = primaryMix(c.r, c.g, c.b);

                return {
                    ...c,
                    share,
                    name,
                    mix
                };
            })
            .filter(c => c.share >= MIN_SHARE)
            .sort((a, b) => b.share - a.share)
            .slice(0, MAX_COLORS);

        // Render results
        if (!colors.length) {
            listEl.innerHTML = `
                <div class="mix">
                    Object detected but colors are too mixed / low contrast.
                </div>`;
            return;
        }

        let html = "";

        // Summary of dominant color
        const top = colors[0];
        html += `
            <div class="summary">
                <div class="summary-title">Dominant Color</div>
                <div class="summary-text">
                    \( {top.name} ( \){top.share.toFixed(1)}%) —
                    ${top.mix.pct}
                </div>
            </div>
        `;

        colors.forEach(c => {

            html += `
                <div class="item">
                    <div class="sw" style="background:rgb(\( {c.r}, \){c.g},${c.b})"></div>
                    <div class="info">
                        <div class="top">
                            <span>${c.name}</span>
                            <span>${c.share.toFixed(1)}%</span>
                        </div>
                        <div class="bar">
                            <i style="width:${c.share}%"></i>
                        </div>
                        <div class="mix">${c.mix.pct}</div>
                    </div>
                </div>
            `;
        });

        listEl.innerHTML = html;
    }

    function drawROI() {

        const w = view.width;
        const h = view.height;

        const roiW = Math.floor(w * ROI_WIDTH);
        const roiH = Math.floor(h * ROI_HEIGHT);
        const roiX = Math.floor((w - roiW) / 2);
        const roiY = Math.floor((h - roiH) / 2);

        ctx.save();
        ctx.strokeStyle = "#00ff9d";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 6]);
        ctx.strokeRect(roiX + 1.5, roiY + 1.5, roiW - 3, roiH - 3);
        ctx.restore();
    }

    function loop() {

        raf = requestAnimationFrame(loop);

        if (source === "video" && video.readyState >= 2) {

            // Keep canvas size matching video
            if (view.width !== video.videoWidth || view.height !== video.videoHeight) {
                view.width = video.videoWidth || 640;
                view.height = video.videoHeight || 480;
            }

            ctx.drawImage(video, 0, 0, view.width, view.height);
            drawROI();

            const now = performance.now();
            if (now - lastAnalysis > 350) {   // \~3 fps analysis
                lastAnalysis = now;
                analyze();
            }
        }
        else if (source === "photo" && photoImg) {

            ctx.drawImage(photoImg, 0, 0, view.width, view.height);
            drawROI();
            analyze();
        }
    }

    // Button handlers
    document.getElementById("start").addEventListener("click", () => {
        startCamera();
    });

    document.getElementById("flip").addEventListener("click", () => {
        facing = facing === "environment" ? "user" : "environment";
        if (stream) startCamera();
    });

    document.getElementById("photo").addEventListener("change", e => {

        const file = e.target.files[0];
        if (!file) return;

        stopCamera();

        const url = URL.createObjectURL(file);
        const img = new Image();

        img.onload = () => {

            photoImg = img;
            source = "photo";

            // Fit image into canvas while keeping aspect
            const maxW = 640;
            const scale = Math.min(1, maxW / img.width);
            view.width = Math.round(img.width * scale);
            view.height = Math.round(img.height * scale);

            setMsg("");
            loop();
        };

        img.src = url;
    });

    // Initial message
    setMsg("Tap Start Camera or Upload Photo.");

})();
