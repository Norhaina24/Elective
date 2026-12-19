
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

    const MAX_ROWS = 6;
    const MIN_SHARE = 2;

    function setMsg(text) {
        msg.style.display = text ? "flex" : "none";
        msg.textContent = text || "";
    }

    function stopCamera() {
        if (stream) {
            stream.getTracks().forEach(track => track.stop());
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
                "Camera is unavailable here. Open this site in Chrome over HTTPS and allow camera access, or choose a photo."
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
                "Camera permission was blocked or the camera is unavailable. Allow camera access in your browser settings, or use a photo."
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

        const top = Math.max(r, g, b);

        if (top < 40) {

            return {
                pct: "R0% G0% B0%",
                made: "Very dark / near black"
            };
        }

        const total = r + g + b;

        const parts = [];

        if (r >= top * 0.6) {
            parts.push("Red");
        }

        if (g >= top * 0.6) {
            parts.push("Green");
        }

        if (b >= top * 0.6) {
            parts.push("Blue");
        }

        let made = parts.join(" + ");

        if (parts.length === 3) {
            made += " (combined light)";
        }

        return {
            pct:
                `R${Math.round(r / total * 100)}% ` +
                `G${Math.round(g / total * 100)}% ` +
                `B${Math.round(b / total * 100)}%`,

            made: made
        };
    }

    function render(items, total) {

        listEl.textContent = "";

        if (!items.length) {

            const empty = document.createElement("div");

            empty.className = "mix";

            empty.textContent =
                "No clear colors found. Try better lighting or another image.";

            listEl.append(empty);

            return;
        }

        items.forEach(k => {

            const pct = k.count / total * 100;

            const r = Math.round(k.r / k.count);
            const g = Math.round(k.g / k.count);
            const b = Math.round(k.b / k.count);

            const row = document.createElement("div");
            row.className = "item";

            const sw = document.createElement("div");
            sw.className = "sw";
            sw.style.background = `rgb(${r},${g},${b})`;

            const info = document.createElement("div");
            info.className = "info";

            const top = document.createElement("div");
            top.className = "top";

            const name = document.createElement("span");
            name.textContent = k.name;

            const percent = document.createElement("span");
            percent.textContent = pct.toFixed(1) + "%";

            top.append(name, percent);

            const bar = document.createElement("div");
            bar.className = "bar";

            const fill = document.createElement("i");
            fill.style.width = Math.max(2, pct) + "%";

            bar.append(fill);

            const mix = primaryMix(r, g, b);

            const mixEl = document.createElement("div");
            mixEl.className = "mix";

            mixEl.textContent =
                `RGB(${r}, ${g}, ${b}) · ${mix.pct} · ${mix.made}`;

            info.append(top, bar, mixEl);

            row.append(sw, info);

            listEl.append(row);
        });
    }

    function analyze() {

        const pixels = ctx.getImageData(
            0,
            0,
            view.width,
            view.height
        ).data;

        const step =
            4 * Math.max(
                1,
                Math.floor(
                    Math.sqrt(
                        view.width * view.height / 25000
                    )
                )
            );

        const buckets = {};

        let total = 0;

        for (let i = 0; i < pixels.length; i += step) {

            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];

            const hsv = rgb2hsv(r, g, b);

            const name = nameColor(
                hsv.h,
                hsv.s,
                hsv.v
            );

            const item = buckets[name] || (
                buckets[name] = {
                    name: name,
                    count: 0,
                    r: 0,
                    g: 0,
                    b: 0
                }
            );

            item.count++;

            item.r += r;
            item.g += g;
            item.b += b;

            total++;
        }

        const ranked = Object.values(buckets).sort(
            (a, b) => b.count - a.count
        );

        let shown = ranked
            .filter(k => k.count / total * 100 >= MIN_SHARE)
            .slice(0, MAX_ROWS);

        if (!shown.length) {
            shown = ranked.slice(0, 1);
        }

        render(shown, total);
    }

    function drawSource() {

        let w = 0;
        let h = 0;

        if (source === "video") {
            w = video.videoWidth;
            h = video.videoHeight;
        }

        else if (photoImg) {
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

        if (view.width !== cw || view.height !== ch) {
            view.width = cw;
            view.height = ch;
        }

        ctx.save();

        if (source === "video" && facing === "user") {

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

    function loop() {

        if (drawSource()) {

            const now = performance.now();

            if (now - lastAnalysis > 500) {

                analyze();

                lastAnalysis = now;
            }

            ctx.strokeStyle = "#ffffffcc";

            ctx.lineWidth = Math.max(
                3,
                view.width / 160
            );

            ctx.strokeRect(
                2,
                2,
                view.width - 4,
                view.height - 4
            );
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

                ctx.strokeStyle = "#ffffffcc";

                ctx.lineWidth = Math.max(
                    3,
                    view.width / 160
                );

                ctx.strokeRect(
                    2,
                    2,
                    view.width - 4,
                    view.height - 4
                );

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
