package java.lang;

public final class System {
    public static final java.io.PrintStream out = new java.io.PrintStream(null), err = out;
    private System() { }
    public static native long currentTimeMillis();
    public static native void arraycopy(Object a, int i, Object b, int j, int n);
    public static native int identityHashCode(Object o);
    public static native String getProperty(String key);
    public static void exit(int code) { Runtime.getRuntime().exit(code); }
    public static void gc() { }
}
