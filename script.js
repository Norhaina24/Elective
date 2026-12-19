(function () {
    var view = document.getElementById('view');
    var ctx = view.getContext('2d', { willReadFrequently: true });

    var msg = document.getElementById('msg');
    var listEl = document.getElementById('list');

    var video = document.createElement('video');
    video.setAttribute('playsinline', '');
    video.muted = true;

    var stream = null;
    var facing = 'environment';
    var source = null;
    var raf = 0;
    var lastAnalysis = 0;
    var photoImg = null;
    var analyzing = false;

    function setMsg(text) {
        msg.style.display = text ? 'flex' : 'none';
        msg.textContent = text || '';
    }

    function stopCamera() {
        if (stream) {
            stream.getTracks().forEach(function (track) {
                track.stop();
            });
            stream = null;
        }

        cancelAnimationFrame(raf);
        raf = 0;
    }

    async function startCamera() {
        stopCamera();
        photoImg = null;
        source = null;

        if (!navigator.mediaDevices ||
            !navigator.mediaDevices.getUserMedia) {
            setMsg('Camera unavailable. Use a photo instead.');
            return;
        }

        try {
            stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: facing },
                    width: { ideal: 1280 },
                    height: { ideal: 720 }
                },
                audio: false
            });

            video.srcObject = stream;
            await video.play();

            source = 'video';
            lastAnalysis = 0;
            setMsg('');
            loop();

        } catch (error) {
            stopCamera();
            setMsg('Camera blocked or unavailable. Allow camera access.');
        }
    }

    function drawSource() {
        var w, h;

        if (source === 'video') {
            w = video.videoWidth;
            h = video.videoHeight;
        } else if (photoImg) {
            w = photoImg.naturalWidth;
            h = photoImg.naturalHeight;
        }

        if (!w || !h) return false;

        var scale = Math.min(1, 960 / Math.max(w, h));
        var cw = Math.round(w * scale);
        var ch = Math.round(h * scale);

        if (view.width !== cw || view.height !== ch) {
            view.width = cw;
            view.height = ch;
        }

        ctx.save();

        if (source === 'video' && facing === 'user') {
            ctx.translate(cw, 0);
            ctx.scale(-1, 1);
        }

        ctx.drawImage(
            source === 'video' ? video : photoImg,
            0, 0, cw, ch
        );

        ctx.restore();
        return true;
    }

    function drawBorder() {
        var w = view.width;
        var h = view.height;
        var lw = Math.max(4, w / 160);

        ctx.strokeStyle = '#fff';
        ctx.lineWidth = lw;
        ctx.strokeRect(lw / 2, lw / 2, w - lw, h - lw);
    }

    async function analyze() {
        if (analyzing) return;

        analyzing = true;

        try {
            var image = view.toDataURL('image/jpeg', 0.8);

            var response = await fetch('/analyze', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    image: image
                })
            });

            var data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(data.error || 'Analysis failed');
            }

            render(data.colors);

        } catch (error) {
            console.error(error);
            if (source === 'video') {
                setMsg('Unable to connect to the Python analyzer.');
            }
        } finally {
            analyzing = false;
        }
    }

    function render(colors) {
        listEl.textContent = '';

        colors.forEach(function (color) {
            var row = document.createElement('div');
            row.className = 'item';

            var sw = document.createElement('div');
            sw.className = 'sw';
            sw.style.background =
                'rgb(' + color.rgb.join(',') + ')';

            var info = document.createElement('div');
            info.className = 'info';

            var top = document.createElement('div');
            top.className = 'top';

            var name = document.createElement('span');
            name.textContent = color.name;

            var percentage = document.createElement('span');
            percentage.textContent =
                Math.round(color.percentage) + '%';

            top.appendChild(name);
            top.appendChild(percentage);

            var bar = document.createElement('div');
            bar.className = 'bar';

            var fill = document.createElement('i');
            fill.style.width = color.percentage + '%';

            bar.appendChild(fill);

            var mix = document.createElement('div');
            mix.className = 'mix';
            mix.textContent = color.mix + ' · ' + color.made;

            info.appendChild(top);
            info.appendChild(bar);
            info.appendChild(mix);

            row.appendChild(sw);
            row.appendChild(info);

            listEl.appendChild(row);
        });
    }

    function loop() {
        if (!drawSource()) {
            raf = requestAnimationFrame(loop);
            return;
        }

        drawBorder();

        var now = performance.now();
        if (now - lastAnalysis > 900) {
            lastAnalysis = now;
            analyze();
        }

        raf = requestAnimationFrame(loop);
    }

    function loadPhoto(file) {
        if (!file) return;

        stopCamera();
        source = null;

        var reader = new FileReader();
        reader.onload = function () {
            photoImg = new Image();
            photoImg.onload = function () {
                source = 'photo';
                setMsg('');
                drawSource();
                drawBorder();
                analyze();
            };
            photoImg.src = reader.result;
        };
        reader.readAsDataURL(file);
    }

    document.getElementById('start').addEventListener('click', startCamera);

    document.getElementById('flip').addEventListener('click', function () {
        facing = facing === 'environment' ? 'user' : 'environment';
        if (stream) startCamera();
    });

    document.getElementById('photo').addEventListener('change', function (e) {
        loadPhoto(e.target.files[0]);
    });
})();