// input.js — keyboard + mouse state, edge-triggered presses, click targets.
// DOM access is guarded so the logic can run headless in Node for playtests.

var Input = {
  keys: {},
  pressed: {},
  mouse: { x: 480, y: 200, down: false },
  clicked: null, // {x, y} of the last mouse click, consumed once by main.js
};

function _isGameKey(code) {
  return code === 'Space' || code === 'ArrowUp' || code === 'ArrowDown' ||
    code === 'ArrowLeft' || code === 'ArrowRight';
}

function attachInput(canvas) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  window.addEventListener('keydown', function (e) {
    if (_isGameKey(e.code)) e.preventDefault();
    if (!Input.keys[e.code]) Input.pressed[e.code] = true;
    Input.keys[e.code] = true;
  });
  window.addEventListener('keyup', function (e) {
    Input.keys[e.code] = false;
  });
  window.addEventListener('blur', function () {
    Input.keys = {};
    Input.mouse.down = false;
  });
  if (canvas) {
    canvas.addEventListener('mousemove', function (e) {
      var r = canvas.getBoundingClientRect();
      var sx = CFG.W / r.width;
      var sy = CFG.H / r.height;
      Input.mouse.x = (e.clientX - r.left) * sx;
      Input.mouse.y = (e.clientY - r.top) * sy;
    });
    canvas.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      var r = canvas.getBoundingClientRect();
      var sx = CFG.W / r.width;
      var sy = CFG.H / r.height;
      Input.mouse.x = (e.clientX - r.left) * sx;
      Input.mouse.y = (e.clientY - r.top) * sy;
      Input.mouse.down = true;
      Input.clicked = { x: Input.mouse.x, y: Input.mouse.y };
    });
    window.addEventListener('mouseup', function (e) {
      if (e.button === 0) Input.mouse.down = false;
    });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
}

function consumePressed(code) {
  if (Input.pressed[code]) {
    Input.pressed[code] = false;
    return true;
  }
  return false;
}

function endFrameInput() {
  Input.pressed = {};
  Input.clicked = null;
}

function moveVector() {
  var x = 0;
  var y = 0;
  if (Input.keys.KeyA || Input.keys.ArrowLeft) x -= 1;
  if (Input.keys.KeyD || Input.keys.ArrowRight) x += 1;
  if (Input.keys.KeyW || Input.keys.ArrowUp) y -= 1;
  if (Input.keys.KeyS || Input.keys.ArrowDown) y += 1;
  if (x !== 0 && y !== 0) {
    var inv = 1 / Math.sqrt(2);
    x *= inv;
    y *= inv;
  }
  return { x: x, y: y };
}

function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}
