/** Translucent pointer drawn over the game screen for pointer-driven MIDlets. Positions are in game pixels. */
export class Cursor {
  constructor(screen, dot, send) { this.screen = screen; this.dot = dot; this.send = send; this.x = 0; this.y = 0; this.held = false; }
  show(on) { this.dot.hidden = !on; if (on && !this.placed) { this.placed = true; this.x = this.screen.width / 2; this.y = this.screen.height / 2; } this.draw(); }
  draw() { this.dot.style.left = `${((this.x + 0.5) / this.screen.width) * 100}%`; this.dot.style.top = `${((this.y + 0.5) / this.screen.height) * 100}%`; }
  move(dx, dy) {
    this.x = Math.max(0, Math.min(this.screen.width - 1, this.x + dx));
    this.y = Math.max(0, Math.min(this.screen.height - 1, this.y + dy));
    this.draw();
    if (this.held) this.send('ptrDrag', this.x, this.y);
  }
  press(down) {
    if (down === this.held) return;
    this.held = down; this.dot.classList.toggle('down', down);
    this.send(down ? 'ptrDown' : 'ptrUp', this.x, this.y);
  }
}
