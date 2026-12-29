package javax.microedition.lcdui;

public class Spacer extends Item {
    private int h;
    public Spacer(int w, int h) { this.h = h; }
    public void setMinimumSize(int w, int h) { this.h = h; changed(); }
    int body(int w) { return h; }
    void paintBody(Graphics g, int y, int w, boolean focus) { }
}
