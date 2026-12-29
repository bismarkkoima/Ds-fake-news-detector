package javax.microedition.lcdui;

public final class Font {
    public static final int STYLE_PLAIN = 0, STYLE_BOLD = 1, STYLE_ITALIC = 2, STYLE_UNDERLINED = 4, SIZE_SMALL = 8, SIZE_MEDIUM = 0, SIZE_LARGE = 16, FACE_SYSTEM = 0, FACE_MONOSPACE = 32, FACE_PROPORTIONAL = 64, FONT_STATIC_TEXT = 0, FONT_INPUT_TEXT = 1;
    private int face, style, size; // slots 0..2 are read by natives
    private static final Font normal = new Font(0, 0, 0);
    private Font(int f, int s, int z) { face = f; style = s; size = z; }
    public static Font getDefaultFont() { return normal; }
    public static Font getFont(int spec) { return normal; }
    public static Font getFont(int f, int s, int z) {
        if ((s & ~7) != 0 || z != 0 && z != 8 && z != 16 || f != 0 && f != 32 && f != 64) throw new IllegalArgumentException();
        return new Font(f, s, z);
    }
    public int getFace() { return face; }
    public int getStyle() { return style; }
    public int getSize() { return size; }
    public boolean isPlain() { return style == 0; }
    public boolean isBold() { return (style & 1) != 0; }
    public boolean isItalic() { return (style & 2) != 0; }
    public boolean isUnderlined() { return (style & 4) != 0; }
    public native int getHeight();
    public native int getBaselinePosition();
    public native int stringWidth(String s);
    public int charWidth(char c) { return stringWidth(String.valueOf(c)); }
    public int charsWidth(char[] c, int off, int len) { return stringWidth(new String(c, off, len)); }
    public int substringWidth(String s, int off, int len) { return stringWidth(s.substring(off, off + len)); }
    public boolean equals(Object o) { return o instanceof Font && ((Font) o).face == face && ((Font) o).style == style && ((Font) o).size == size; }
    public int hashCode() { return face | style | size; }
}
