package java.lang;

public final class StringBuffer implements CharSequence {
    public StringBuffer() { set(""); }
    public StringBuffer(int n) { set(""); }
    public StringBuffer(String s) { set(s); }
    private native void set(String s);
    public native int length();
    public int capacity() { return length() + 16; }
    public void ensureCapacity(int n) { }
    public native void setLength(int n);
    public native char charAt(int i);
    public native void setCharAt(int i, char c);
    public void getChars(int a, int b, char[] dst, int at) { toString().getChars(a, b, dst, at); }
    public native StringBuffer append(String s);
    public StringBuffer append(Object o) { return append(String.valueOf(o)); }
    public StringBuffer append(char[] c) { return append(new String(c)); }
    public StringBuffer append(char[] c, int off, int len) { return append(new String(c, off, len)); }
    public StringBuffer append(boolean v) { return append(String.valueOf(v)); }
    public StringBuffer append(char v) { return append(String.valueOf(v)); }
    public StringBuffer append(int v) { return append(String.valueOf(v)); }
    public StringBuffer append(long v) { return append(String.valueOf(v)); }
    public StringBuffer append(float v) { return append(String.valueOf(v)); }
    public StringBuffer append(double v) { return append(String.valueOf(v)); }
    public native StringBuffer delete(int a, int b);
    public StringBuffer deleteCharAt(int i) { return delete(i, i + 1); }
    public native StringBuffer insert(int at, String s);
    public StringBuffer insert(int at, Object o) { return insert(at, String.valueOf(o)); }
    public StringBuffer insert(int at, char[] c) { return insert(at, new String(c)); }
    public StringBuffer insert(int at, boolean v) { return insert(at, String.valueOf(v)); }
    public StringBuffer insert(int at, char v) { return insert(at, String.valueOf(v)); }
    public StringBuffer insert(int at, int v) { return insert(at, String.valueOf(v)); }
    public StringBuffer insert(int at, long v) { return insert(at, String.valueOf(v)); }
    public StringBuffer insert(int at, float v) { return insert(at, String.valueOf(v)); }
    public StringBuffer insert(int at, double v) { return insert(at, String.valueOf(v)); }
    public native StringBuffer reverse();
    public native String toString();
}
