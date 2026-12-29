package java.lang;

public final class StringBuilder implements CharSequence {
    public StringBuilder() { set(""); }
    public StringBuilder(int n) { set(""); }
    public StringBuilder(String s) { set(s); }
    private native void set(String s);
    public native int length();
    public int capacity() { return length() + 16; }
    public void ensureCapacity(int n) { }
    public native void setLength(int n);
    public native char charAt(int i);
    public native void setCharAt(int i, char c);
    public void getChars(int a, int b, char[] dst, int at) { toString().getChars(a, b, dst, at); }
    public native StringBuilder append(String s);
    public StringBuilder append(Object o) { return append(String.valueOf(o)); }
    public StringBuilder append(char[] c) { return append(new String(c)); }
    public StringBuilder append(char[] c, int off, int len) { return append(new String(c, off, len)); }
    public StringBuilder append(boolean v) { return append(String.valueOf(v)); }
    public StringBuilder append(char v) { return append(String.valueOf(v)); }
    public StringBuilder append(int v) { return append(String.valueOf(v)); }
    public StringBuilder append(long v) { return append(String.valueOf(v)); }
    public StringBuilder append(float v) { return append(String.valueOf(v)); }
    public StringBuilder append(double v) { return append(String.valueOf(v)); }
    public native StringBuilder delete(int a, int b);
    public StringBuilder deleteCharAt(int i) { return delete(i, i + 1); }
    public native StringBuilder insert(int at, String s);
    public StringBuilder insert(int at, Object o) { return insert(at, String.valueOf(o)); }
    public StringBuilder insert(int at, char[] c) { return insert(at, new String(c)); }
    public StringBuilder insert(int at, boolean v) { return insert(at, String.valueOf(v)); }
    public StringBuilder insert(int at, char v) { return insert(at, String.valueOf(v)); }
    public StringBuilder insert(int at, int v) { return insert(at, String.valueOf(v)); }
    public StringBuilder insert(int at, long v) { return insert(at, String.valueOf(v)); }
    public StringBuilder insert(int at, float v) { return insert(at, String.valueOf(v)); }
    public StringBuilder insert(int at, double v) { return insert(at, String.valueOf(v)); }
    public native StringBuilder reverse();
    public native String toString();
}
