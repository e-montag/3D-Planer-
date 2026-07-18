// app.js — main controller: tab navigation, room list, room edit form, wiring.
const App = {
  editingRoomId: null,
  currentShape: 'rect',
  segments: [], // working array while editing poly room: [{length, turn}]
  measureTargetId: null,

  init() {
    Rooms.load();
    this._bindTabs();
    this._bindRoomsView();
    this._bindRoomModal();
    this._bindMeasureModal();
    this._bindPlanTab();
    this._bind3DTab();
    this.renderRoomsList();
  },

  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
  },

  openModal(id) { document.getElementById(id).classList.remove('hidden'); },
  closeModal(id) {
    document.getElementById(id).classList.add('hidden');
    if (id === 'modal-measure') Measure.close();
  },

  // ---------------- Tabs ----------------
  _bindTabs() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => this.switchView(btn.dataset.view));
    });
    document.querySelectorAll('[data-close]').forEach(btn => {
      btn.addEventListener('click', () => this.closeModal(btn.dataset.close));
    });
  },

  switchView(viewId) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === viewId));
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.view === viewId));
    if (viewId === 'view-plan') {
      requestAnimationFrame(() => Plan2D.resize());
    }
    if (viewId === 'view-3d') {
      requestAnimationFrame(() => { Viewer3D.resize(); Viewer3D.buildFromRooms(); });
    }
  },

  // ---------------- Rooms list view ----------------
  _bindRoomsView() {
    document.getElementById('btn-add-room').addEventListener('click', () => this.openRoomModal(null));
  },

  renderRoomsList() {
    const list = document.getElementById('rooms-list');
    list.innerHTML = '';
    if (!Rooms.data.length) {
      list.innerHTML = `<div class="empty-state"><span class="glyph">◲</span>Ще немає жодної кімнати.<br>Натисни «+», щоб додати першу.</div>`;
    } else {
      Rooms.data.forEach(room => {
        const card = document.createElement('div');
        card.className = 'card room-card';
        card.innerHTML = `
          <div class="swatch" style="background:${room.color}"></div>
          <div class="info">
            <div class="name">${this._esc(room.name || 'Кімната')}</div>
            <div class="dims">${Rooms.dimsLabel(room)} · h ${room.height.toFixed(2)} м</div>
          </div>
          <div class="area">${Rooms.area(room).toFixed(1)} м²</div>
        `;
        card.addEventListener('click', () => this.openRoomModal(room.id));
        list.appendChild(card);
      });
    }
    const total = Rooms.totalArea();
    document.getElementById('header-sub').textContent = `${Rooms.data.length} кімнат · ${total.toFixed(1)} м²`;
  },

  _esc(s) { return s.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); },

  // ---------------- Room edit modal ----------------
  _bindRoomModal() {
    document.getElementById('shape-rect').addEventListener('click', () => this._setShape('rect'));
    document.getElementById('shape-poly').addEventListener('click', () => this._setShape('poly'));
    document.getElementById('btn-add-segment').addEventListener('click', () => this._addSegment());
    document.getElementById('btn-save-room').addEventListener('click', () => this._saveRoom());
    document.getElementById('btn-delete-room').addEventListener('click', () => this._deleteRoom());

    document.querySelectorAll('[data-measure-target]').forEach(btn => {
      btn.addEventListener('click', () => Measure.open(btn.dataset.measureTarget));
    });
  },

  openRoomModal(roomId) {
    this.editingRoomId = roomId;
    const room = roomId ? Rooms.get(roomId) : null;

    document.getElementById('room-modal-title').textContent = room ? 'Редагувати кімнату' : 'Нова кімната';
    document.getElementById('btn-delete-room').classList.toggle('hidden', !room);
    document.getElementById('room-name').value = room ? room.name : '';
    document.getElementById('room-height').value = room ? room.height : 2.60;

    if (room && room.shape === 'poly') {
      this._setShape('poly');
      this.segments = room.segments.map(s => ({ ...s }));
      this._renderSegments();
    } else {
      this._setShape('rect');
      document.getElementById('rect-length').value = room ? room.length : '';
      document.getElementById('rect-width').value = room ? room.width : '';
      this.segments = [];
    }

    this.openModal('modal-room');
  },

  _setShape(shape) {
    this.currentShape = shape;
    document.getElementById('shape-rect').className = 'btn btn-small ' + (shape === 'rect' ? 'btn-fill' : 'btn-ghost');
    document.getElementById('shape-poly').className = 'btn btn-small ' + (shape === 'poly' ? 'btn-fill' : 'btn-ghost');
    document.getElementById('fields-rect').classList.toggle('hidden', shape !== 'rect');
    document.getElementById('fields-poly').classList.toggle('hidden', shape !== 'poly');
    if (shape === 'poly' && this.segments.length === 0) {
      this.segments = [
        { length: 4, turn: 90 },
        { length: 3, turn: 90 },
        { length: 4, turn: 90 },
        { length: 3, turn: 90 },
      ];
      this._renderSegments();
    }
  },

  _addSegment() {
    this.segments.push({ length: 2, turn: 90 });
    this._renderSegments();
  },

  _removeSegment(idx) {
    this.segments.splice(idx, 1);
    this._renderSegments();
  },

  _renderSegments() {
    const wrap = document.getElementById('segments-list');
    wrap.innerHTML = '';
    this.segments.forEach((seg, i) => {
      const row = document.createElement('div');
      row.className = 'segment-row';
      row.innerHTML = `
        <div class="seg-num">${i + 1}</div>
        <input type="number" step="0.01" placeholder="Довжина, м" value="${seg.length}" data-role="len" data-idx="${i}">
        <input type="number" step="1" placeholder="Поворот, °" value="${seg.turn}" data-role="turn" data-idx="${i}">
        <button class="seg-remove" data-idx="${i}">×</button>
      `;
      wrap.appendChild(row);
    });
    wrap.querySelectorAll('input[data-role="len"]').forEach(inp => {
      inp.addEventListener('input', (e) => {
        this.segments[+e.target.dataset.idx].length = parseFloat(e.target.value) || 0;
        this._updateClosureNote();
      });
    });
    wrap.querySelectorAll('input[data-role="turn"]').forEach(inp => {
      inp.addEventListener('input', (e) => {
        this.segments[+e.target.dataset.idx].turn = parseFloat(e.target.value) || 0;
        this._updateClosureNote();
      });
    });
    wrap.querySelectorAll('.seg-remove').forEach(btn => {
      btn.addEventListener('click', (e) => this._removeSegment(+e.target.dataset.idx));
    });
    this._updateClosureNote();
  },

  _updateClosureNote() {
    const note = document.getElementById('closure-note');
    if (this.segments.length < 3) {
      note.textContent = 'Додай хоча б 3 стіни.';
      note.className = 'closure-note';
      return;
    }
    const gap = Rooms.closureGap(this.segments);
    if (gap < 0.05) {
      note.textContent = `Контур замкнено (розбіжність ${(gap * 100).toFixed(0)} см).`;
      note.className = 'closure-note ok';
    } else {
      note.textContent = `Контур не замкнутий: розбіжність ${gap.toFixed(2)} м. Перевір довжини/кути стін — останню стіну буде добудовано автоматично.`;
      note.className = 'closure-note warn';
    }
  },

  _saveRoom() {
    const name = document.getElementById('room-name').value.trim() || 'Кімната';
    const height = parseFloat(document.getElementById('room-height').value) || 2.6;

    let payload = { name, height, shape: this.currentShape };

    if (this.currentShape === 'rect') {
      const length = parseFloat(document.getElementById('rect-length').value);
      const width = parseFloat(document.getElementById('rect-width').value);
      if (!length || !width) { this.toast('Вкажи довжину і ширину кімнати.'); return; }
      payload.length = length;
      payload.width = width;
    } else {
      if (this.segments.length < 3) { this.toast('Додай хоча б 3 стіни.'); return; }
      if (this.segments.some(s => !s.length || s.length <= 0)) { this.toast('Заповни довжину кожної стіни.'); return; }
      payload.segments = this.segments.map(s => ({ ...s }));
    }

    if (this.editingRoomId) {
      Rooms.update(this.editingRoomId, payload);
    } else {
      Rooms.add(payload);
    }
    this.closeModal('modal-room');
    this.renderRoomsList();
  },

  _deleteRoom() {
    if (!this.editingRoomId) return;
    if (confirm('Видалити цю кімнату?')) {
      Rooms.remove(this.editingRoomId);
      this.closeModal('modal-room');
      this.renderRoomsList();
    }
  },

  // ---------------- Measure modal wiring ----------------
  _bindMeasureModal() {
    document.getElementById('btn-start-measure').addEventListener('click', () => Measure.start());
    document.getElementById('btn-measure-tap').addEventListener('click', () => Measure.tap());
    document.getElementById('btn-measure-apply').addEventListener('click', () => Measure.apply());
    document.getElementById('btn-measure-retry').addEventListener('click', () => Measure.retry());
  },

  // ---------------- Plan tab ----------------
  _bindPlanTab() {
    Plan2D.init();
    document.getElementById('plan-zoom-in').addEventListener('click', () => Plan2D.zoom(8));
    document.getElementById('plan-zoom-out').addEventListener('click', () => Plan2D.zoom(-8));
    document.getElementById('plan-rotate-room').addEventListener('click', () => Plan2D.rotateSelected());
  },

  // ---------------- 3D tab ----------------
  _bind3DTab() {
    Viewer3D.init();
    document.getElementById('btn-mode-orbit').addEventListener('click', () => this._set3DMode('orbit'));
    document.getElementById('btn-mode-walk').addEventListener('click', () => this._set3DMode('walk'));
    document.getElementById('btn-rebuild-3d').addEventListener('click', () => Viewer3D.buildFromRooms());
  },

  _set3DMode(mode) {
    Viewer3D.setMode(mode);
    document.getElementById('btn-mode-orbit').className = 'btn btn-small ' + (mode === 'orbit' ? 'btn-fill' : 'btn-ghost');
    document.getElementById('btn-mode-walk').className = 'btn btn-small ' + (mode === 'walk' ? 'btn-fill' : 'btn-ghost');
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());
