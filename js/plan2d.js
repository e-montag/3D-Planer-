// plan2d.js — top-down 2D canvas: draws rooms, supports drag positioning + rotate.
const Plan2D = {
  canvas: null,
  ctx: null,
  pxPerMeter: 40,
  selectedId: null,
  dragging: null, // { id, startX, startY, startTouchX, startTouchY }

  init() {
    this.canvas = document.getElementById('plan-canvas');
    this.ctx = this.canvas.getContext('2d');
    this._bindEvents();
    this.resize();
  },

  resize() {
    const wrap = document.getElementById('plan-canvas-wrap');
    const w = wrap.clientWidth;
    const h = Math.round(w * 0.9);
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = w * dpr;
    this.canvas.height = h * dpr;
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.viewW = w;
    this.viewH = h;
    this.render();
  },

  zoom(delta) {
    this.pxPerMeter = Math.max(10, Math.min(120, this.pxPerMeter + delta));
    this.render();
  },

  rotateSelected() {
    if (!this.selectedId) { App.toast('Спочатку обери кімнату на плані'); return; }
    const room = Rooms.get(this.selectedId);
    if (!room) return;
    room.rotation = ((room.rotation || 0) + 90) % 360;
    Rooms.save();
    this.render();
  },

  // --- coordinate transforms: world meters -> screen px (origin centered, y flipped) ---
  worldToScreen(x, y) {
    return {
      x: this.viewW / 2 + (x - this.centerX) * this.pxPerMeter,
      y: this.viewH / 2 - (y - this.centerY) * this.pxPerMeter,
    };
  },
  screenToWorld(px, py) {
    return {
      x: (px - this.viewW / 2) / this.pxPerMeter + this.centerX,
      y: -(py - this.viewH / 2) / this.pxPerMeter + this.centerY,
    };
  },

  _updateCenter() {
    const b = Rooms.overallBounds();
    this.centerX = (b.minX + b.maxX) / 2;
    this.centerY = (b.minY + b.maxY) / 2;
  },

  render() {
    if (!this.ctx) return;
    this._updateCenter();
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // grid
    ctx.strokeStyle = 'rgba(44,87,114,0.5)';
    ctx.lineWidth = 1;
    const gridStep = this.pxPerMeter;
    const offX = (this.viewW / 2 - this.centerX * this.pxPerMeter) % gridStep;
    const offY = (this.viewH / 2 - this.centerY * this.pxPerMeter) % gridStep;
    for (let x = offX; x < this.viewW; x += gridStep) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, this.viewH); ctx.stroke();
    }
    for (let y = offY; y < this.viewH; y += gridStep) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(this.viewW, y); ctx.stroke();
    }

    Rooms.data.forEach(room => {
      const pts = Rooms.worldPolygon(room).map(p => this.worldToScreen(p.x, p.y));
      ctx.beginPath();
      pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = room.color + '33';
      ctx.fill();
      ctx.strokeStyle = room.id === this.selectedId ? '#F2A541' : room.color;
      ctx.lineWidth = room.id === this.selectedId ? 3 : 2;
      ctx.stroke();

      // label
      const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
      const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
      ctx.fillStyle = '#F7F5EF';
      ctx.font = '600 12px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(room.name || 'Кімната', cx, cy - 2);
      ctx.fillStyle = '#C9D6DD';
      ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.fillText(Rooms.area(room).toFixed(1) + ' м²', cx, cy + 13);
    });

    // scale bar
    ctx.strokeStyle = '#F2A541';
    ctx.lineWidth = 2;
    const barY = this.viewH - 14;
    ctx.beginPath();
    ctx.moveTo(12, barY); ctx.lineTo(12 + this.pxPerMeter, barY);
    ctx.stroke();
    ctx.fillStyle = '#F2A541';
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText('1 м', 12, barY - 4);
  },

  _hitTest(px, py) {
    const world = this.screenToWorld(px, py);
    // test topmost-added first
    for (let i = Rooms.data.length - 1; i >= 0; i--) {
      const room = Rooms.data[i];
      const poly = Rooms.worldPolygon(room);
      if (this._pointInPoly(world, poly)) return room;
    }
    return null;
  },

  _pointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
        (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  },

  _bindEvents() {
    const canvas = this.canvas;
    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    };

    const onDown = (e) => {
      const pos = getPos(e);
      const room = this._hitTest(pos.x, pos.y);
      if (room) {
        this.selectedId = room.id;
        const world = this.screenToWorld(pos.x, pos.y);
        this.dragging = { id: room.id, offX: room.x - world.x, offY: room.y - world.y };
      } else {
        this.selectedId = null;
      }
      this.render();
    };
    const onMove = (e) => {
      if (!this.dragging) return;
      e.preventDefault();
      const pos = getPos(e);
      const world = this.screenToWorld(pos.x, pos.y);
      const room = Rooms.get(this.dragging.id);
      if (room) {
        room.x = world.x + this.dragging.offX;
        room.y = world.y + this.dragging.offY;
        this.render();
      }
    };
    const onUp = () => {
      if (this.dragging) { Rooms.save(); }
      this.dragging = null;
    };

    canvas.addEventListener('mousedown', onDown);
    canvas.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    canvas.addEventListener('touchstart', onDown, { passive: true });
    canvas.addEventListener('touchmove', onMove, { passive: false });
    canvas.addEventListener('touchend', onUp);

    window.addEventListener('resize', () => this.resize());
  },
};
