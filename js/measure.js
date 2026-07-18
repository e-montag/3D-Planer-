// measure.js — best-effort camera+sensor wall-length estimator.
//
// Method: user stands at ONE fixed spot holding the phone at a known height.
// They aim a crosshair at the base of point A of a wall and tap; then, WITHOUT
// moving their feet, they pivot/tilt the phone to aim at point B and tap again.
// From the phone's tilt (pitch) at each tap we get the ground distance from the
// phone to that point (basic trigonometry: distance = height / tan(pitch)).
// From the compass heading at each tap we get the angle between the two rays.
// The wall length is then found with the law of cosines. This is an estimate:
// it assumes a level floor, a fixed pivot point, and reasonably accurate
// device sensors — always usable as a starting number the person can correct.
const Measure = {
  stream: null,
  phoneHeight: 1.2,
  pointA: null, // { dist, heading }
  pointB: null,
  targetInput: null,
  orientationHandler: null,
  lastOrientation: null,

  async open(targetInputId) {
    this.targetInput = document.getElementById(targetInputId);
    this.pointA = null;
    this.pointB = null;
    document.getElementById('measure-setup').classList.remove('hidden');
    document.getElementById('measure-camera').classList.add('hidden');
    document.getElementById('measure-result').classList.add('hidden');
    document.getElementById('measure-step-hint').textContent = 'Крок 1 з 3: введи висоту телефону над підлогою';
    ['dot-a', 'dot-b', 'dot-r'].forEach(id => document.getElementById(id).classList.remove('done'));
    App.openModal('modal-measure');
  },

  async start() {
    this.phoneHeight = parseFloat(document.getElementById('measure-phone-height').value) || 1.2;

    // iOS 13+ requires an explicit user-gesture permission request for orientation sensors.
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      try {
        const resp = await DeviceOrientationEvent.requestPermission();
        if (resp !== 'granted') {
          App.toast('Без доступу до датчиків орієнтації вимір неможливий. Введи довжину вручну.');
          return;
        }
      } catch (e) {
        App.toast('Не вдалося запросити доступ до датчиків.');
        return;
      }
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch (e) {
      App.toast('Немає доступу до камери. Дозволь доступ у налаштуваннях Safari.');
      return;
    }

    const video = document.getElementById('measure-video');
    video.srcObject = this.stream;

    this.orientationHandler = (e) => { this.lastOrientation = e; };
    window.addEventListener('deviceorientation', this.orientationHandler);

    document.getElementById('measure-setup').classList.add('hidden');
    document.getElementById('measure-camera').classList.remove('hidden');
    document.getElementById('measure-step-hint').textContent = 'Крок 2 з 3: наведи приціл на основу стіни й тапни';
  },

  _readAngles() {
    const o = this.lastOrientation;
    if (!o) return null;
    // beta: front-back tilt (-180..180), ~90 when phone held upright facing forward like a camera viewfinder.
    // pitch below horizontal = 90 - beta (clamped to a sane measuring range).
    const pitchBelowHorizontal = 90 - Math.abs(o.beta || 90);
    const heading = (typeof o.webkitCompassHeading === 'number') ? o.webkitCompassHeading : (o.alpha || 0);
    return { pitch: pitchBelowHorizontal, heading };
  },

  tap() {
    const angles = this._readAngles();
    if (!angles || angles.pitch <= 2) {
      App.toast('Нахили телефон нижче, щоб приціл дивився на підлогу біля стіни.');
      return;
    }
    const dist = this.phoneHeight / Math.tan(angles.pitch * Math.PI / 180);

    if (!this.pointA) {
      this.pointA = { dist, heading: angles.heading };
      document.getElementById('dot-a').classList.add('done');
      document.getElementById('measure-readout').textContent = `Точка A: ≈${dist.toFixed(2)} м від тебе. Тепер наведи на точку B.`;
      document.getElementById('btn-measure-tap').textContent = 'Точка B';
      document.getElementById('measure-step-hint').textContent = 'Крок 2 з 3: наведи приціл на другий кінець стіни й тапни';
    } else if (!this.pointB) {
      this.pointB = { dist, heading: angles.heading };
      document.getElementById('dot-b').classList.add('done');
      this._finish();
    }
  },

  _finish() {
    const a = this.pointA, b = this.pointB;
    let deltaHeading = Math.abs(a.heading - b.heading);
    if (deltaHeading > 180) deltaHeading = 360 - deltaHeading;
    const rad = deltaHeading * Math.PI / 180;
    const length = Math.sqrt(a.dist ** 2 + b.dist ** 2 - 2 * a.dist * b.dist * Math.cos(rad));

    document.getElementById('dot-r').classList.add('done');
    document.getElementById('measure-camera').classList.add('hidden');
    document.getElementById('measure-result').classList.remove('hidden');
    document.getElementById('measure-result-text').innerHTML =
      `Орієнтовна довжина: <b>${length.toFixed(2)} м</b><br>Це наближення — звір із «Мірилом» або рулеткою і за потреби виправ число вручну.`;
    document.getElementById('measure-step-hint').textContent = 'Крок 3 з 3: перевір результат';
    this._resultValue = length;
    this._stopCamera();
  },

  apply() {
    if (this.targetInput && this._resultValue) {
      this.targetInput.value = this._resultValue.toFixed(2);
      this.targetInput.dispatchEvent(new Event('input'));
    }
    App.closeModal('modal-measure');
  },

  retry() {
    this.pointA = null;
    this.pointB = null;
    document.getElementById('measure-result').classList.add('hidden');
    document.getElementById('measure-camera').classList.remove('hidden');
    document.getElementById('measure-readout').textContent = 'Наведи приціл на основу стіни (точка A)';
    document.getElementById('btn-measure-tap').textContent = 'Точка A';
    ['dot-a', 'dot-b', 'dot-r'].forEach(id => document.getElementById(id).classList.remove('done'));
    document.getElementById('measure-step-hint').textContent = 'Крок 2 з 3: наведи приціл на основу стіни й тапни';
  },

  _stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    if (this.orientationHandler) {
      window.removeEventListener('deviceorientation', this.orientationHandler);
      this.orientationHandler = null;
    }
  },

  close() {
    this._stopCamera();
  },
};
