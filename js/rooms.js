// rooms.js — data model, geometry (turtle-graphics polygon builder), persistence.
const STORAGE_KEY = 'apartment-planner:v1';

const PALETTE = ['#F2A541', '#7FB2D9', '#7FD99A', '#D97F9E', '#C9A0F2', '#F2D06B', '#7FDCD9'];

const Rooms = {
  data: [], // array of room objects

  load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      this.data = raw ? JSON.parse(raw) : [];
    } catch (e) {
      this.data = [];
    }
  },

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch (e) {
      console.warn('Не вдалося зберегти дані', e);
    }
  },

  nextColor() {
    return PALETTE[this.data.length % PALETTE.length];
  },

  add(room) {
    room.id = 'r' + Date.now() + Math.floor(Math.random() * 1000);
    if (room.x === undefined) room.x = 0;
    if (room.y === undefined) room.y = 0;
    if (room.rotation === undefined) room.rotation = 0;
    if (!room.color) room.color = this.nextColor();
    this.data.push(room);
    this.save();
    return room;
  },

  update(id, patch) {
    const r = this.get(id);
    if (r) { Object.assign(r, patch); this.save(); }
    return r;
  },

  remove(id) {
    this.data = this.data.filter(r => r.id !== id);
    this.save();
  },

  get(id) {
    return this.data.find(r => r.id === id);
  },

  // Build a rectangular room's segment list (turtle graphics: length + left-turn deg)
  rectSegments(length, width) {
    return [
      { length: length, turn: 90 },
      { length: width, turn: 90 },
      { length: length, turn: 90 },
      { length: width, turn: 90 },
    ];
  },

  // Turtle-graphics -> polygon points in local meters (start at 0,0 heading east/+X)
  polygonFromSegments(segments) {
    let x = 0, y = 0, heading = 0; // heading in degrees, 0 = +X, turn is CCW (left)
    const pts = [{ x, y }];
    segments.forEach(seg => {
      const rad = heading * Math.PI / 180;
      x += seg.length * Math.cos(rad);
      y += seg.length * Math.sin(rad);
      pts.push({ x, y });
      heading += seg.turn;
    });
    return pts;
  },

  // Closure gap between last point and first point (meters)
  closureGap(segments) {
    const pts = this.polygonFromSegments(segments);
    const first = pts[0];
    const last = pts[pts.length - 1];
    return Math.hypot(last.x - first.x, last.y - first.y);
  },

  // Full local polygon for a room (rect or poly), points already closed (last==first dropped)
  localPolygon(room) {
    const segments = room.shape === 'rect'
      ? this.rectSegments(room.length, room.width)
      : room.segments;
    const pts = this.polygonFromSegments(segments);
    pts.pop(); // drop duplicate closing point
    return pts;
  },

  // Signed area (for centroid / floor rendering); positive = CCW
  polygonArea(pts) {
    let area = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      area += a.x * b.y - b.x * a.y;
    }
    return Math.abs(area) / 2;
  },

  // World-space polygon: apply room rotation (deg) then translate by room.x, room.y
  worldPolygon(room) {
    const local = this.localPolygon(room);
    const rad = (room.rotation || 0) * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    return local.map(p => ({
      x: room.x + (p.x * cos - p.y * sin),
      y: room.y + (p.x * sin + p.y * cos),
    }));
  },

  area(room) {
    return this.polygonArea(this.localPolygon(room));
  },

  totalArea() {
    return this.data.reduce((sum, r) => sum + this.area(r), 0);
  },

  dimsLabel(room) {
    if (room.shape === 'rect') {
      return `${room.length.toFixed(2)} × ${room.width.toFixed(2)} м`;
    }
    return `${room.segments.length} стін`;
  },

  // Bounding box across all rooms in world space (meters)
  overallBounds() {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    this.data.forEach(r => {
      this.worldPolygon(r).forEach(p => {
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      });
    });
    if (!isFinite(minX)) return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
    return { minX, minY, maxX, maxY };
  },
};
