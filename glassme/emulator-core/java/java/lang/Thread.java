package java.lang;

public class Thread implements Runnable {
    public static final int MIN_PRIORITY = 1, NORM_PRIORITY = 5, MAX_PRIORITY = 10;
    private static int count;
    private Runnable target;
    private String name;
    private int priority = NORM_PRIORITY;
    private boolean started;
    public Thread() { this(null, null); }
    public Thread(Runnable r) { this(r, null); }
    public Thread(String n) { this(null, n); }
    public Thread(Runnable r, String n) { target = r; name = n == null ? "Thread-" + count++ : n; }
    public void run() { if (target != null) target.run(); }
    public synchronized void start() {
        if (started) throw new IllegalThreadStateException();
        started = true;
        start0();
    }
    private native void start0();
    public static native Thread currentThread();
    public static native void sleep(long ms) throws InterruptedException;
    public static native void yield();
    public final native boolean isAlive();
    public native void interrupt();
    public final native void join() throws InterruptedException;
    public static native int activeCount();
    public final void setPriority(int p) { if (p < 1 || p > 10) throw new IllegalArgumentException(); priority = p; }
    public final int getPriority() { return priority; }
    public final String getName() { return name; }
    public String toString() { return "Thread[" + name + "," + priority + "]"; }
}
