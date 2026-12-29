package javax.microedition.lcdui;

public class ImageItem extends Item {
    private Image image;
    private String alt;
    public ImageItem(String l, Image i, int layout, String a) { this(l, i, layout, a, PLAIN); }
    public ImageItem(String l, Image i, int layout, String a, int mode) { label = l; image = i; alt = a; setLayout(layout); }
    public Image getImage() { return image; }
    public void setImage(Image i) { image = i; changed(); }
    public String getAltText() { return alt; }
    public void setAltText(String a) { alt = a; }
    public int getAppearanceMode() { return PLAIN; }
    int body(int w) { return image == null ? 0 : image.getHeight() + 2; }
    void paintBody(Graphics g, int y, int w, boolean focus) {
        if (image == null) return;
        int l = getLayout() & 3;
        g.drawImage(image, l == LAYOUT_CENTER ? w / 2 : l == LAYOUT_RIGHT ? w - 4 : 4, y, Graphics.TOP | (l == LAYOUT_CENTER ? Graphics.HCENTER : l == LAYOUT_RIGHT ? Graphics.RIGHT : Graphics.LEFT));
        if (focus) { g.setColor(0x0B5ED7); g.drawRect(1, y - 1, w - 4, body(w)); }
    }
}
