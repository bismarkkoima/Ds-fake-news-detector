package java.util;

public abstract class TimerTask implements Runnable {
    long at, period;
    boolean cancelled, scheduled, fixed;
    protected TimerTask() { }
    public abstract void run();
    public boolean cancel() { boolean r = !cancelled && scheduled; cancelled = true; return r; }
    public long scheduledExecutionTime() { return at; }
}
