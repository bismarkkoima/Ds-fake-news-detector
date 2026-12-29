package javax.microedition.lcdui;

public abstract class CustomItem extends Item {
    protected static final int TRAVERSE_HORIZONTAL = 1, TRAVERSE_VERTICAL = 2, KEY_PRESS = 4, KEY_RELEASE = 8, KEY_REPEAT = 16, POINTER_PRESS = 32, POINTER_RELEASE = 64, POINTER_DRAG = 128, NONE = 0;
    protected CustomItem(String l) { label = l; }
    protected abstract int getMinContentWidth();
    protected abstract int getMinContentHeight();
    protected abstract int getPrefContentWidth(int h);
    protected abstract int getPrefContentHeight(int w);
    protected abstract void paint(Graphics g, int w, int h);
    protected void keyPressed(int k) { }
    protected void keyReleased(int k) { }
    protected void keyRepeated(int k) { }
    protected void pointerPressed(int x, int y) { }
    protected void pointerReleased(int x, int y) { }
    protected void pointerDragged(int x, int y) { }
    protected void showNotify() { }
    protected void hideNotify() { }
    protected void sizeChanged(int w, int h) { }
    protected boolean traverse(int dir, int w, int h, int[] r) { return false; }
    protected void traverseOut() { }
    protected int getInteractionModes() { return KEY_PRESS | KEY_RELEASE; }
    public int getGameAction(int k) { return k == -1 ? 1 : k == -2 ? 6 : k == -3 ? 2 : k == -4 ? 5 : k == -5 ? 8 : 0; }
    protected final void invalidate() { changed(); }
    protected final void repaint() { changed(); }
    protected final void repaint(int x, int y, int w, int h) { changed(); }
    boolean active() { return true; }
    int body(int w) { return getPrefContentHeight(w - 8) + 2; }
    void paintBody(Graphics g, int y, int w, boolean focus) {
        Graphics n = new Graphics(g.image);
        n.translate(g.getTranslateX() + 4, g.getTranslateY() + y);
        n.setClip(0, 0, w - 8, body(w));
        paint(n, w - 8, body(w) - 2);
    }
    boolean key(int code) { if (code == -1 || code == -2) return false; keyPressed(code); super.key(code); keyReleased(code); return true; }
}
