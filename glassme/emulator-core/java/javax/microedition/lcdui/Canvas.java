package javax.microedition.lcdui;

public abstract class Canvas extends Displayable {
    public static final int UP = 1, DOWN = 6, LEFT = 2, RIGHT = 5, FIRE = 8, GAME_A = 9, GAME_B = 10, GAME_C = 11, GAME_D = 12;
    public static final int KEY_NUM0 = 48, KEY_NUM1 = 49, KEY_NUM2 = 50, KEY_NUM3 = 51, KEY_NUM4 = 52, KEY_NUM5 = 53, KEY_NUM6 = 54, KEY_NUM7 = 55, KEY_NUM8 = 56, KEY_NUM9 = 57, KEY_STAR = 42, KEY_POUND = 35;
    private boolean full;
    boolean suppress;
    protected Canvas() { }
    protected abstract void paint(Graphics g);
    protected void keyPressed(int k) { }
    protected void keyReleased(int k) { }
    protected void keyRepeated(int k) { }
    protected void pointerPressed(int x, int y) { }
    protected void pointerReleased(int x, int y) { }
    protected void pointerDragged(int x, int y) { }
    protected void showNotify() { }
    protected void hideNotify() { }
    public boolean isDoubleBuffered() { return true; }
    public boolean hasPointerEvents() { return true; }
    public boolean hasPointerMotionEvents() { return true; }
    public boolean hasRepeatEvents() { return true; }
    public void setFullScreenMode(boolean f) {
        if (f == full) return;
        full = f;
        sizeChanged(getWidth(), getHeight());
        repaint();
    }
    public int getHeight() { return full ? Display.H : super.getHeight(); }
    public int getGameAction(int k) {
        switch (k) {
            case -1: case KEY_NUM2: return UP;
            case -2: case KEY_NUM8: return DOWN;
            case -3: case KEY_NUM4: return LEFT;
            case -4: case KEY_NUM6: return RIGHT;
            case -5: case KEY_NUM5: return FIRE;
            case KEY_NUM1: return GAME_A;
            case KEY_NUM3: return GAME_B;
            case KEY_NUM7: return GAME_C;
            case KEY_NUM9: return GAME_D;
        }
        return 0;
    }
    public int getKeyCode(int a) {
        switch (a) {
            case UP: return -1; case DOWN: return -2; case LEFT: return -3; case RIGHT: return -4; case FIRE: return -5;
            case GAME_A: return KEY_NUM1; case GAME_B: return KEY_NUM3; case GAME_C: return KEY_NUM7; case GAME_D: return KEY_NUM9;
        }
        throw new IllegalArgumentException();
    }
    public String getKeyName(int k) {
        switch (k) {
            case -1: return "Up"; case -2: return "Down"; case -3: return "Left"; case -4: return "Right"; case -5: return "Select";
            case -6: return "Left soft key"; case -7: return "Right soft key"; case -10: return "Send"; case -11: return "End";
        }
        return k > 0 ? String.valueOf((char) k) : "Key " + k;
    }
    public final void repaint() { redraw(); }
    public final void repaint(int x, int y, int w, int h) { redraw(); }
    public final void serviceRepaints() { if (Display.current == this) Display.paintNow(); }

    boolean hasBar() { return !full; }
    void paintAll(Graphics g) {
        int top = full || getTitle() == null ? 0 : Screen.BAR;
        if (!full) paintTitle(g);
        g.setColor(0);
        g.translate(0, top);
        g.setClip(0, 0, getWidth(), getHeight());
        g.setFont(Font.getDefaultFont());
        paint(g);
        if (!full) paintBar(new Graphics(g.image));
    }
    void show(Image buffer) {
        Graphics g = new Graphics(Display.screen);
        int top = full || getTitle() == null ? 0 : Screen.BAR;
        g.drawImage(buffer, 0, top, 0);
        if (!full) { paintTitle(g); paintBar(g); }
    }
    void key(int type, int k) {
        if (suppress && getGameAction(k) != 0) return;
        if (type == Host.KEY_DOWN) keyPressed(k); else if (type == Host.KEY_UP) keyReleased(k); else keyRepeated(k);
    }
    void pointer(int type, int x, int y) {
        if (!full && getTitle() != null) y -= Screen.BAR;
        if (type == Host.PTR_DOWN) pointerPressed(x, y); else if (type == Host.PTR_UP) pointerReleased(x, y); else pointerDragged(x, y);
    }
}
