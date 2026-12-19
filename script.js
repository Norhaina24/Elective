
const canvas = document.getElementById("view");
const ctx = canvas.getContext("2d");

const msg = document.getElementById("msg");
const objectsEl = document.getElementById("objects");
const resultsEl = document.getElementById("results");

const video = document.createElement("video");

video.setAttribute("playsinline", "");
video.muted = true;

let model = null;
let stream = null;
let facing = "environment";

let source = "video";
let currentImage = null;

let detecting = false;
let stopped = true;

const MIN_SCORE = 0.55;
const MAX_OBJECTS = 5;

const tempCanvas = document.createElement("canvas");
const tempCtx = tempCanvas.getContext("2d", {
    willReadFrequently: true
});

function showMessage(text) {
    msg.style.display = text ? "flex" : "none";
    msg.textContent = text || "";
}

async function loadModel() {
    try {
        showMessage("Loading AI Object Detection Model...");

        await tf.ready();

        model = await cocoSsd.load();

        showMessage("AI Model Ready. Start Camera.");

    } catch (error) {
        showMessage("AI model failed to load. Check your internet connection.");
    }
}

function stopCamera() {
    stopped = true;

    if (stream) {
        stream.getTracks().forEach(track => track.stop());
        stream = null;
    }
}

async function startCamera() {
    stopCamera();

    currentImage = null;
    source = "video";

    if (!model) {
        showMessage("Please wait. AI model is loading.");
        return;
    }

    if (!navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia) {

        showMessage("Camera unavailable. Open using HTTPS or upload a photo.");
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

        stopped = false;

        showMessage("");

        detectLoop();

    } catch (error) {
        showMessage("Camera permission denied or camera unavailable.");
    }
}

function flipCamera() {
    facing = facing === "environment"
        ? "user"
        : "environment";

    startCamera();
}

function getColorName(r, g, b) {
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);

    const delta = max - min;

    if (max < 35) return "Black";

    if (delta < 25) {
        if (max > 220) return "White";
        if (max > 150) return "Light Gray";
        return "Gray";
    }

    let hue = 0;

    if (max === r) {
        hue = ((g - b) / delta) % 6;
    } else if (max === g) {
        hue = (b - r) / delta + 2;
    } else {
        hue = (r - g) / delta + 4;
    }

    hue *= 60;

    if (hue < 0) hue += 360;

    if (hue < 15 || hue >= 345) return "Red";
    if (hue < 40) return "Orange";
    if (hue < 65) return "Yellow";
    if (hue < 150) return "Green";
    if (hue < 195) return "Cyan";
    if (hue < 250) return "Blue";
    if (hue < 290) return "Purple";
    if (hue < 330) return "Magenta";

    return "Pink";
}

function analyzeObject(image, box) {
    const [x, y, w, h] = box;

    const sx = Math.max(0, Math.floor(x));
    const sy = Math.max(0, Math.floor(y));

    const sw = Math.min(
        Math.floor(w),
        image.width - sx
    );

    const sh = Math.min(
        Math.floor(h),
        image.height - sy
    );

    if (sw <= 0 || sh <= 0) {
        return [];
    }

    tempCanvas.width = 100;
    tempCanvas.height = 100;

    tempCtx.drawImage(
        image,
        sx,
        sy,
        sw,
        sh,
        0,
        0,
        100,
        100
    );

    const data = tempCtx.getImageData(
        0,
        0,
        100,
        100
    ).data;

    const buckets = {};

    let total = 0;

    for (let i = 0; i < data.length; i += 16) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];

        const name = getColorName(r, g, b);

        if (!buckets[name]) {
            buckets[name] = {
                name,
                count: 0,
                r: 0,
                g: 0,
                b: 0
            };
        }

        buckets[name].count++;

        buckets[name].r += r;
        buckets[name].g += g;
        buckets[name].b += b;

        total++;
    }

    return Object.values(buckets)
        .sort((a, b) => b.count - a.count)
        .slice(0, 4)
        .map(item => {
            const r = Math.round(item.r / item.count);
            const g = Math.round(item.g / item.count);
            const b = Math.round(item.b / item.count);

            return {
                name: item.name,
                percentage: item.count / total * 100,
                rgb: `RGB(${r}, ${g}, ${b})`,
                hex: "#" + [r, g, b]
                    .map(v => v.toString(16).padStart(2, "0"))
                    .join(""),
                r,
                g,
                b
            };
        });
}

function drawBoxes(predictions) {
    ctx.lineWidth = 3;
    ctx.font = "bold 16px Arial";

    predictions.forEach(p => {
        const [x, y, w, h] = p.bbox;

        ctx.strokeStyle = "#00ff88";
        ctx.strokeRect(x, y, w, h);

        const label =
            p.class + " " +
            Math.round(p.score * 100) + "%";

        const textWidth = ctx.measureText(label).width;

        ctx.fillStyle = "#00ff88";

        ctx.fillRect(
            x,
            Math.max(0, y - 25),
            textWidth + 12,
            25
        );

        ctx.fillStyle = "#101010";

        ctx.fillText(
            label,
            x + 6,
            Math.max(18, y - 7)
        );
    });
}

function showObjects(predictions) {
    objectsEl.innerHTML = "";

    if (!predictions.length) {
        objectsEl.textContent = "No object detected. Try another view.";
        return;
    }

    predictions.forEach(p => {
        const div = document.createElement("div");

        div.className = "object-item";

        div.textContent =
            p.class + " - " +
            Math.round(p.score * 100) + "% confidence";

        objectsEl.appendChild(div);
    });
}

function showColors(predictions, image) {
    resultsEl.innerHTML = "";

    if (!predictions.length) {
        resultsEl.textContent =
            "No detected objects to analyze.";
        return;
    }

    predictions.forEach((p, index) => {
        const title = document.createElement("h3");

        title.textContent =
            "Object " + (index + 1) + ": " + p.class;

        resultsEl.appendChild(title);

        const colors = analyzeObject(image, p.bbox);

        colors.forEach(c => {
            const row = document.createElement("div");

            row.className = "color-item";

            const swatch = document.createElement("div");

            swatch.className = "swatch";
            swatch.style.background = c.hex;

            const info = document.createElement("div");

            info.className = "color-info";

            const name = document.createElement("strong");

            name.textContent =
                c.name + " - " +
                c.percentage.toFixed(1) + "%";

            const rgb = document.createElement("div");

            rgb.textContent = c.rgb;

            const bar = document.createElement("div");

            bar.className = "color-bar";

            const fill = document.createElement("div");

            fill.className = "color-fill";
            fill.style.width = c.percentage + "%";

            bar.appendChild(fill);

            info.append(name, rgb, bar);

            row.append(swatch, info);

            resultsEl.appendChild(row);
        });
    });
}

async function detectLoop() {
    if (detecting || stopped) return;

    detecting = true;

    try {
        if (video.videoWidth && video.videoHeight) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;

            ctx.drawImage(
                video,
                0,
                0,
                canvas.width,
                canvas.height
            );

            const predictions = await model.detect(video);

            const detected = predictions
                .filter(p => p.score >= MIN_SCORE)
                .slice(0, MAX_OBJECTS);

            showObjects(detected);
            showColors(detected, video);

            ctx.drawImage(
                video,
                0,
                0,
                canvas.width,
                canvas.height
            );

            drawBoxes(detected);

            showMessage(
                detected.length
                    ? ""
                    : "Searching for objects..."
            );
        }

    } catch (error) {
        showMessage("Detection error. Please restart camera.");
    }

    detecting = false;

    if (!stopped) {
        setTimeout(detectLoop, 400);
    }
}

async function analyzePhoto(file) {
    stopCamera();

    if (!model) {
        showMessage("AI model is still loading.");
        return;
    }

    const img = new Image();

    img.onload = async function() {
        currentImage = img;
        source = "photo";

        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;

        ctx.drawImage(
            img,
            0,
            0,
            canvas.width,
            canvas.height
        );

        showMessage("Detecting objects...");

        const predictions = await model.detect(img);

        const detected = predictions
            .filter(p => p.score >= MIN_SCORE)
            .slice(0, MAX_OBJECTS);

        showObjects(detected);
        showColors(detected, img);

        ctx.drawImage(
            img,
            0,
            0,
            canvas.width,
            canvas.height
        );

        drawBoxes(detected);

        showMessage(
            detected.length
                ? ""
                : "No object detected in this photo."
        );
    };

    img.onerror = function() {
        showMessage("Could not load photo.");
    };

    img.src = URL.createObjectURL(file);
}

document.getElementById("start")
    .addEventListener("click", startCamera);

document.getElementById("flip")
    .addEventListener("click", flipCamera);

document.getElementById("photo")
    .addEventListener("change", event => {
        const file = event.target.files[0];

        if (file) {
            analyzePhoto(file);
        }
    });

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        stopCamera();
    }
});

loadModel();
