// viewer3d.js — builds a full 3D model from all rooms and renders it with three.js.
const Viewer3D = {
  scene: null, camera: null, renderer: null, controls: null,
  mode: 'orbit', // 'orbit' | 'walk'
  walkYaw: 0, walkPitch: 0, walkPos: { x: 0, y: 1.6, z: 0 },
  moveVec: { x: 0, y: 0 },
  lookVec: { x: 0, y: 0 },
  wallThickness: 0.12,

  init() {
    const canvas = document.getElementById('three-canvas');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0e2a3e);
    this.scene.fog = new THREE.Fog(0x0e2a3e, 15, 45);

    this.camera = new THREE.PerspectiveCamera(65, 1, 0.05, 200);
    this.camera.position.set(6, 6, 6);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x223344, 0.9);
    this.scene.add(hemi);
    const dir = new THREE.DirectionalLight(0xffffff, 0.8);
    dir.position.set(5, 10, 3);
    this.scene.add(dir);

    this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.49;

    this._bindJoysticks();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    this._animate();
  },

  resize() {
    const wrap = document.getElementById('viewer-wrap');
    const w = wrap.clientWidth, h = wrap.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  },

  clearModel() {
    if (this.modelGroup) this.scene.remove(this.modelGroup);
    this.modelGroup = new THREE.Group();
    this.scene.add(this.modelGroup);
  },

  buildFromRooms() {
    this.clearModel();
    if (!Rooms.data.length) {
      document.getElementById('viewer-info').textContent = 'Немає кімнат';
      return;
    }
    const b = Rooms.overallBounds();
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;

    let totalArea = 0;
    Rooms.data.forEach(room => {
      const poly = Rooms.worldPolygon(room).map(p => ({ x: p.x - cx, y: p.y - cy }));
      totalArea += Rooms.area(room);
      this._buildRoomMesh(room, poly);
    });

    document.getElementById('viewer-info').textContent =
      `${Rooms.data.length} кімн · ${totalArea.toFixed(1)} м²`;

    // frame camera on whole model
    const size = Math.max(b.maxX - b.minX, b.maxY - b.minY, 3);
    this.camera.position.set(size * 0.6, size * 0.7, size * 0.6);
    this.controls.target.set(0, 0.8, 0);
    this.controls.update();
    this.walkPos = { x: 0, y: 1.6, z: 0 };
  },

  _buildRoomMesh(room, poly) {
    const height = room.height || 2.6;
    const color = new THREE.Color(room.color || '#7FB2D9');

    // floor — build shape in XY then rotate into XZ ground plane
    const floorMat = new THREE.MeshStandardMaterial({ color: color.clone().offsetHSL(0, -0.3, 0.15), side: THREE.DoubleSide, roughness: 0.9 });
    const floorShapePts = poly.map(p => new THREE.Vector2(p.x, p.y));
    const floorShape2 = new THREE.Shape(floorShapePts);
    const floorGeo2 = new THREE.ShapeGeometry(floorShape2);
    floorGeo2.rotateX(Math.PI / 2);
    // ShapeGeometry uses (x,y)->(x,z) after rotateX(90deg): y-coord becomes z, sign flips; adjust by mirroring z
    const posAttr = floorGeo2.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      posAttr.setZ(i, -posAttr.getZ(i));
    }
    posAttr.needsUpdate = true;
    const floorMesh = new THREE.Mesh(floorGeo2, floorMat);
    this.modelGroup.add(floorMesh);

    // ceiling
    const ceilMat = new THREE.MeshStandardMaterial({ color: 0xf7f5ef, side: THREE.DoubleSide, roughness: 1, transparent: true, opacity: 0.35 });
    const ceilMesh = new THREE.Mesh(floorGeo2.clone(), ceilMat);
    ceilMesh.position.y = height;
    this.modelGroup.add(ceilMesh);

    // walls: one box per polygon edge, with door/window gaps
    const wallMat = new THREE.MeshStandardMaterial({ color: color, roughness: 0.85 });
    const t = this.wallThickness;
    const openings = room.openings || [];

    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], bpt = poly[(i + 1) % poly.length];
      const dx = bpt.x - a.x, dz = bpt.y - a.y;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dz, dx);
      const wallOpenings = openings.filter(o => o.wall === i);

      this._buildWallWithOpenings(a, bpt, len, angle, height, t, wallMat, wallOpenings);
    }
  },

  _buildWallWithOpenings(a, b, len, angle, height, thickness, mat, openings) {
    // Build wall as segments along its length, cutting bands for openings.
    // Each opening: { offset (m from a), width (m), type: 'door'|'window' }
    const cuts = openings
      .map(o => ({ start: o.offset, end: o.offset + o.width, type: o.type }))
      .sort((x, y) => x.start - y.start);

    const addBox = (x0, x1, y0, y1) => {
      const w = x1 - x0;
      const h = y1 - y0;
      if (w <= 0.01 || h <= 0.01) return;
      const geo = new THREE.BoxGeometry(w, h, thickness);
      const mesh = new THREE.Mesh(geo, mat);
      const midLocal = (x0 + x1) / 2;
      const midY = (y0 + y1) / 2;
      const wx = a.x + Math.cos(angle) * midLocal;
      const wz = a.y + Math.sin(angle) * midLocal;
      mesh.position.set(wx, midY, wz);
      mesh.rotation.y = -angle;
      this.modelGroup.add(mesh);
    };

    let cursor = 0;
    if (!cuts.length) {
      addBox(0, len, 0, height);
      return;
    }
    cuts.forEach(cut => {
      const s = Math.max(0, Math.min(len, cut.start));
      const e = Math.max(0, Math.min(len, cut.end));
      if (s > cursor) addBox(cursor, s, 0, height);
      if (cut.type === 'door') {
        addBox(s, e, 2.05, height); // lintel above door
      } else {
        addBox(s, e, 0, 0.9);        // below sill
        addBox(s, e, 2.1, height);   // above window
      }
      cursor = Math.max(cursor, e);
    });
    if (cursor < len) addBox(cursor, len, 0, height);
  },

  setMode(mode) {
    this.mode = mode;
    document.getElementById('viewer-mode-label').textContent = mode === 'orbit' ? 'Огляд' : 'Прогулянка';
    document.getElementById('joy-move').style.display = mode === 'walk' ? 'block' : 'none';
    document.getElementById('joy-look').style.display = mode === 'walk' ? 'block' : 'none';
    this.controls.enabled = mode === 'orbit';
    if (mode === 'walk') {
      this.walkYaw = 0; this.walkPitch = 0;
    }
  },

  _bindJoysticks() {
    this._setupStick('joy-move', 'joy-move-knob', (vec) => { this.moveVec = vec; });
    this._setupStick('joy-look', 'joy-look-knob', (vec) => { this.lookVec = vec; });
  },

  _setupStick(padId, knobId, onChange) {
    const pad = document.getElementById(padId);
    const knob = document.getElementById(knobId);
    let active = false;
    const center = { x: 48, y: 48 };
    const max = 30;

    const handle = (clientX, clientY) => {
      const rect = pad.getBoundingClientRect();
      let dx = clientX - rect.left - center.x;
      let dy = clientY - rect.top - center.y;
      const dist = Math.hypot(dx, dy);
      if (dist > max) { dx = dx / dist * max; dy = dy / dist * max; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      onChange({ x: dx / max, y: dy / max });
    };
    const reset = () => {
      active = false;
      knob.style.transform = 'translate(0,0)';
      onChange({ x: 0, y: 0 });
    };

    pad.addEventListener('touchstart', (e) => { active = true; handle(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    pad.addEventListener('touchmove', (e) => { if (active) handle(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    pad.addEventListener('touchend', reset);
    pad.addEventListener('mousedown', (e) => { active = true; handle(e.clientX, e.clientY); });
    window.addEventListener('mousemove', (e) => { if (active) handle(e.clientX, e.clientY); });
    window.addEventListener('mouseup', reset);
  },

  _animate() {
    requestAnimationFrame(() => this._animate());
    if (this.mode === 'orbit') {
      this.controls.update();
    } else {
      // walk mode: joystick look (yaw/pitch) + move relative to yaw
      this.walkYaw -= this.lookVec.x * 0.045;
      this.walkPitch = Math.max(-1.1, Math.min(1.1, this.walkPitch - this.lookVec.y * 0.03));

      const speed = 0.045;
      const fx = Math.sin(this.walkYaw), fz = Math.cos(this.walkYaw);
      const rx = Math.cos(this.walkYaw), rz = -Math.sin(this.walkYaw);
      this.walkPos.x += (fx * -this.moveVec.y + rx * this.moveVec.x) * speed;
      this.walkPos.z += (fz * -this.moveVec.y + rz * this.moveVec.x) * speed;

      this.camera.position.set(this.walkPos.x, 1.6, this.walkPos.z);
      const lookDir = new THREE.Vector3(
        Math.sin(this.walkYaw) * Math.cos(this.walkPitch),
        Math.sin(this.walkPitch),
        Math.cos(this.walkYaw) * Math.cos(this.walkPitch)
      );
      this.camera.lookAt(
        this.walkPos.x + lookDir.x,
        1.6 + lookDir.y,
        this.walkPos.z + lookDir.z
      );
    }
    this.renderer.render(this.scene, this.camera);
  },
};
