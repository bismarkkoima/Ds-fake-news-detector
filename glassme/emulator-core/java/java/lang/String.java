package java.lang;

public final class String implements CharSequence, Comparable {

    public String() { init(""); }
    public String(String s) { init(s); }
    public String(char[] c) { init(c, 0, c.length); }
    public String(char[] c, int off, int len) { init(c, off, len); }
    public String(byte[] b) { decode(b, 0, b.length, null); }
    public String(byte[] b, int off, int len) { decode(b, off, len, null); }
    public String(byte[] b, String enc) throws java.io.UnsupportedEncodingException { check(enc); decode(b, 0, b.length, enc); }
    public String(byte[] b, int off, int len, String enc) throws java.io.UnsupportedEncodingException { check(enc); decode(b, off, len, enc); }
    public String(StringBuffer b) { init(b.toString()); }
    private static void check(String enc) throws java.io.UnsupportedEncodingException {
        if (!supported(enc)) throw new java.io.UnsupportedEncodingException(enc);
    }
    private static native boolean supported(String enc);
    private native void init(String s);
    private native void init(char[] c, int off, int len);
    private native void decode(byte[] b, int off, int len, String enc);
    private native byte[] encode(String enc);
    public native int length();
    public native char charAt(int i);
    public native boolean equals(Object o);
    public native int hashCode();
    public native boolean equalsIgnoreCase(String s);
    public native int compareTo(String s);
    public int compareTo(Object o) { return compareTo((String) o); }
    public native boolean regionMatches(boolean ic, int t, String s, int o, int len);
    public native boolean startsWith(String s, int off);
    public boolean startsWith(String s) { return startsWith(s, 0); }
    public native boolean endsWith(String s);
    public int indexOf(int c) { return indexOf(c, 0); }
    public native int indexOf(int c, int from);
    public int indexOf(String s) { return indexOf(s, 0); }
    public native int indexOf(String s, int from);
    public int lastIndexOf(int c) { return lastIndexOf(c, length() - 1); }
    public native int lastIndexOf(int c, int from);
    public String substring(int a) { return substring(a, length()); }
    public native String substring(int a, int b);
    public native String concat(String s);
    public native String replace(char a, char b);
    public native String toLowerCase();
    public native String toUpperCase();
    public native String trim();
    public native String intern();
    public native void getChars(int a, int b, char[] dst, int at);
    public char[] toCharArray() { char[] c = new char[length()]; getChars(0, c.length, c, 0); return c; }
    public byte[] getBytes() { return encode(null); }
    public byte[] getBytes(String enc) throws java.io.UnsupportedEncodingException { check(enc); return encode(enc); }
    public String toString() { return this; }
    public static String valueOf(Object o) { return o == null ? "null" : o.toString(); }
    public static String valueOf(char[] c) { return new String(c); }
    public static String valueOf(char[] c, int off, int len) { return new String(c, off, len); }
    public static String valueOf(boolean b) { return b ? "true" : "false"; }
    public static native String valueOf(char c);
    public static native String valueOf(int i);
    public static native String valueOf(long l);
    public static native String valueOf(float f);
    public static native String valueOf(double d);
}
