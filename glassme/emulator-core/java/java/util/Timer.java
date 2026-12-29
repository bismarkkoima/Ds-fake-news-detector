package java.util;

public class Timer {
    static class Loop extends Thread {
        final Vector tasks = new Vector();
        boolean dead;
        public void run() {
            while (true) {
                TimerTask next = null;
                synchronized (tasks) {
                    if (dead) return;
                    for (int i = tasks.size() - 1; i >= 0; i--) {
                        TimerTask t = (TimerTask) tasks.elementAt(i);
                        if (t.cancelled) tasks.removeElementAt(i);
                        else if (next == null || t.at <= next.at) next = t;
                    }
                    long now = System.currentTimeMillis();
                    if (next == null || next.at > now) {
                        try { if (next == null) tasks.wait(); else tasks.wait(next.at - now); } catch (InterruptedException e) { }
                        continue;
                    }
                    if (next.period <= 0) tasks.removeElement(next);
                }
                long due = next.at;
                next.run();
                if (next.period > 0) next.at = (next.fixed ? due : System.currentTimeMillis()) + next.period;
            }
        }
    }
    private final Loop loop = new Loop();
    public Timer() { loop.start(); }
    private void add(TimerTask t, long at, long period, boolean fixed) {
        if (at < 0) throw new IllegalArgumentException();
        synchronized (loop.tasks) {
            if (loop.dead || t.scheduled || t.cancelled) throw new IllegalStateException();
            t.at = at; t.period = period; t.fixed = fixed; t.scheduled = true;
            loop.tasks.addElement(t);
            loop.tasks.notify();
        }
    }
    private static long in(long d) { if (d < 0) throw new IllegalArgumentException(); return System.currentTimeMillis() + d; }
    private static long per(long p) { if (p <= 0) throw new IllegalArgumentException(); return p; }
    public void schedule(TimerTask t, long delay) { add(t, in(delay), 0, false); }
    public void schedule(TimerTask t, Date d) { add(t, d.getTime(), 0, false); }
    public void schedule(TimerTask t, long delay, long p) { add(t, in(delay), per(p), false); }
    public void schedule(TimerTask t, Date d, long p) { add(t, d.getTime(), per(p), false); }
    public void scheduleAtFixedRate(TimerTask t, long delay, long p) { add(t, in(delay), per(p), true); }
    public void scheduleAtFixedRate(TimerTask t, Date d, long p) { add(t, d.getTime(), per(p), true); }
    public void cancel() { synchronized (loop.tasks) { loop.dead = true; loop.tasks.removeAllElements(); loop.tasks.notify(); } }
}
