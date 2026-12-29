package java.lang;

public class Runtime {
    private static final Runtime it = new Runtime();
    private Runtime() { }
    public static Runtime getRuntime() { return it; }
    public native void exit(int code);
    public long freeMemory() { return 6L << 20; }
    public long totalMemory() { return 8L << 20; }
    public void gc() { }
}
