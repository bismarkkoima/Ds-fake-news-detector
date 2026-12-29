package javax.microedition.lcdui.game;

import javax.microedition.lcdui.Graphics;

public abstract class Layer {
    int x, y, width, height;
    boolean visible = true;
    Layer() { }
    public void setPosition(int a, int b) { x = a; y = b; }
    public void move(int dx, int dy) { x += dx; y += dy; }
    public final int getX() { return x; }
    public final int getY() { return y; }
    public final int getWidth() { return width; }
    public final int getHeight() { return height; }
    public void setVisible(boolean v) { visible = v; }
    public final boolean isVisible() { return visible; }
    public abstract void paint(Graphics g);
}
