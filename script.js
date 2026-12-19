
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

    // Analyze only the center scan area
    function analyze() {

        const x = Math.floor(
            view.width * (1 - ROI_WIDTH) / 2
        );

        const y = Math.floor(
            view.height * (1 - ROI_HEIGHT) / 2
        );

        const w = Math.floor(
            view.width * ROI_WIDTH
        );

        const h = Math.floor(
            view.height * ROI_HEIGHT
        );

        const pixels = ctx.getImageData(
            x,
            y,
            w,
            h
        ).data;

        const buckets = {};

        let total = 0;

        // Sampling step to improve performance on phones
        const step = 16;

        for (let i = 0; i < pixels.length; i += step) {

            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];

            if (
                r === undefined ||
                g === undefined ||
                b === undefined
            ) {
                continue;
            }

            const hsv = rgb2hsv(r, g, b);

            const name = nameColor(
                hsv.h,
                hsv.s,
                hsv.v
            );

            if (!buckets[name]) {

                buckets[name] = {
                    name: name,
                    count: 0,
                    r: 0,
                    g: 0,
                    b: 0
                };
            }

            const item = buckets[name];

            item.count++;

            item.r += r;
            item.g += g;
            item.b += b;

            total++;
        }

        const ranked = Object.values(buckets).sort(
            (a, b) => b.count - a.count
        );

        const shown = ranked
            .filter(item => {
                return item.count / total * 100 >= MIN_SHARE;
            })
            .slice(0, MAX_COLORS);

        render(shown, total);
    }

    function render(items, total) {

        listEl.textContent = "";

        if (!items.length || total === 0) {

            const empty = document.createElement("div");

            empty.className = "mix";

            empty.textContent =
                "No clear colors found. Try better lighting or another image.";

            listEl.append(empty);

            return;
        }

        // Combined composition summary
        const summary = document.createElement("div");

        summary.className = "summary";

        const summaryTitle = document.createElement("div");

        summaryTitle.className = "summary-title";

        summaryTitle.textContent =
            "Combined Color Composition";

        const summaryText = document.createElement("div");

        summaryText.className = "summary-text";

        summaryText.textContent =
            items.map(item => {
                return item.name + " " +
                    (item.count / total * 100).toFixed(1) + "%";
            }).join(" + ");

        summary.append(
            summaryTitle,
            summaryText
        );

        listEl.append(summary);

        items.forEach(item => {

            const pct = item.count / total * 100;

            const r = Math.round(item.r / item.count);
            const g = Math.round(item.g / item.count);
            const b = Math.round(item.b / item.count);

            const row = document.createElement("div");

            row.className = "item";

            const sw = document.createElement("div");

            sw.className = "sw";

            sw.style.background =
                `rgb(${r},${g},${b})`;

            const info = document.createElement("div");

            info.className = "info";

            const top = document.createElement("div");

            top.className = "top";

            const name = document.createElement("span");

            name.textContent = item.name;

            const percent = document.createElement("span");

            percent.textContent =
                pct.toFixed(1) + "%";

            top.append(
                name,
                percent
            );

            const bar = document.createElement("div");

            bar.className = "bar";

            const fill = document.createElement("i");

            fill.style.width =
                Math.max(2, pct) + "%";

            bar.append(fill);

            const mix = primaryMix(r, g, b);

            const mixEl = document.createElement("div");

            mixEl.className = "mix";

            mixEl.textContent =
                `RGB(${r}, ${g}, ${b}) · ${mix.pct}`;

            info.append(
                top,
                bar,
                mixEl
            );

            row.append(
                sw,
                info
            );

            listEl.append(row);
        });
    }

    // Draw camera or photo to canvas
    function drawSource() {

        let w = 0;
        let h = 0;

        if (source === "video") {

            w = video.videoWidth;
            h = video.videoHeight;

        } else if (photoImg) {

            w = photoImg.naturalWidth;
            h = photoImg.naturalHeight;
        }

        if (!w || !h) {
            return false;
        }

        const scale = Math.min(
            1,
            960 / Math.max(w, h)
        );

        const cw = Math.round(w * scale);
        const ch = Math.round(h * scale);

        if (
            view.width !== cw ||
            view.height !== ch
        ) {

            view.width = cw;
            view.height = ch;
        }

        ctx.save();

        if (
            source === "video" &&
            facing === "user"
        ) {

            ctx.translate(cw, 0);
            ctx.scale(-1, 1);
        }

        ctx.drawImage(
            source === "video" ? video : photoImg,
            0,
            0,
            cw,
            ch
        );

        ctx.restore();

        return true;
    }

    // Draw visual scanning guide after analysis
    function drawScanGuide() {

        const x = view.width * (1 - ROI_WIDTH) / 2;
        const y = view.height * (1 - ROI_HEIGHT) / 2;

        const w = view.width * ROI_WIDTH;
        const h = view.height * ROI_HEIGHT;

        // Dim the outside area
        ctx.fillStyle = "rgba(0,0,0,0.38)";

        ctx.fillRect(
            0,
            0,
            view.width,
            y
        );

        ctx.fillRect(
            0,
            y + h,
            view.width,
            view.height - y - h
        );

        ctx.fillRect(
            0,
            y,
            x,
            h
        );

        ctx.fillRect(
            x + w,
            y,
            view.width - x - w,
            h
        );

        // Green scan frame
        ctx.strokeStyle = "#00ff9d";

        ctx.lineWidth = Math.max(
            3,
            view.width / 180
        );

        ctx.strokeRect(
            x,
            y,
            w,
            h
        );
    }

    function loop() {

        if (drawSource()) {

            const now = performance.now();

            if (now - lastAnalysis > 700) {

                // Analyze BEFORE drawing guide
                analyze();

                lastAnalysis = now;
            }

            drawScanGuide();
        }

        if (source === "video") {

            raf = requestAnimationFrame(loop);
        }
    }

    document.getElementById("start")
        .addEventListener("click", startCamera);

    document.getElementById("flip")
        .addEventListener("click", () => {

            facing = facing === "environment"
                ? "user"
                : "environment";

            startCamera();
        });

    document.getElementById("photo")
        .addEventListener("change", event => {

            const file =
                event.target.files &&
                event.target.files[0];

            if (!file) {
                return;
            }

            stopCamera();

            const img = new Image();

            img.onload = () => {

                photoImg = img;

                source = "photo";

                setMsg("");

                drawSource();

                analyze();

                drawScanGuide();

                URL.revokeObjectURL(img.src);
            };

            img.onerror = () => {

                setMsg(
                    "Could not open this image. Please choose another photo."
                );
            };

            img.src = URL.createObjectURL(file);
        });

    document.addEventListener(
        "visibilitychange",
        () => {

            if (document.hidden) {
                stopCamera();
            }
        }
    );

})();
