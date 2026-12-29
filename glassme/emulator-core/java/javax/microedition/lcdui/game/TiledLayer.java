package javax.microedition.lcdui.game;

import javax.microedition.lcdui.*;

public class TiledLayer extends Layer {
    Image image;
    int cols, rows, tw, th, per;
    int[] cells, anim = new int[4];
    int animCount;
    public TiledLayer(int c, int r, Image i, int w, int h) {
        if (c < 1 || r < 1) throw new IllegalArgumentException();
        cols = c; rows = r; cells = new int[c * r];
        setStaticTileSet(i, w, h);
    }
    public void setStaticTileSet(Image i, int w, int h) {
        if (w < 1 || h < 1 || i.getWidth() % w != 0 || i.getHeight() % h != 0) throw new IllegalArgumentException();
        image = i; tw = w; th = h; per = i.getWidth() / w;
        width = cols * w; height = rows * h;
    }
    private int tiles() { return per * (image.getHeight() / th); }
    public int createAnimatedTile(int t) {
        if (t < 0 || t > tiles()) throw new IndexOutOfBoundsException();
        if (animCount == anim.length) { int[] a = new int[animCount * 2]; System.arraycopy(anim, 0, a, 0, animCount); anim = a; }
        anim[animCount++] = t;
        return -animCount;
    }
    public void setAnimatedTile(int a, int t) { if (a >= 0 || -a > animCount) throw new IndexOutOfBoundsException(); anim[-a - 1] = t; }
    public int getAnimatedTile(int a) { if (a >= 0 || -a > animCount) throw new IndexOutOfBoundsException(); return anim[-a - 1]; }
    private int index(int c, int r) { if (c < 0 || r < 0 || c >= cols || r >= rows) throw new IndexOutOfBoundsException(); return r * cols + c; }
    public void setCell(int c, int r, int t) { if (t > tiles() || -t > animCount) throw new IndexOutOfBoundsException(); cells[index(c, r)] = t; }
    public int getCell(int c, int r) { return cells[index(c, r)]; }
    public void fillCells(int c, int r, int w, int h, int t) { for (int j = 0; j < h; j++) for (int i = 0; i < w; i++) setCell(c + i, r + j, t); }
    public final int getCellWidth() { return tw; }
    public final int getCellHeight() { return th; }
    public final int getColumns() { return cols; }
    public final int getRows() { return rows; }
    int tile(int c, int r) { int t = cells[r * cols + c]; return t < 0 ? anim[-t - 1] : t; }
    public final void paint(Graphics g) {
        if (!visible) return;
        int cx = g.getClipX() - x, cy = g.getClipY() - y;
        int c0 = Math.max(0, cx / tw), r0 = Math.max(0, cy / th), c1 = Math.min(cols - 1, (cx + g.getClipWidth()) / tw), r1 = Math.min(rows - 1, (cy + g.getClipHeight()) / th);
        for (int r = r0; r <= r1; r++) for (int c = c0; c <= c1; c++) {
            int t = tile(c, r) - 1;
            if (t >= 0) g.drawRegion(image, t % per * tw, t / per * th, tw, th, 0, x + c * tw, y + r * th, 0);
        }
    }
}
