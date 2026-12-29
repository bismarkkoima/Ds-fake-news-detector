import javax.microedition.midlet.MIDlet;
/** Rough interpreter speed: about 11 bytecodes per inner iteration. */
public class Bench extends MIDlet {
    static int f(int a) { return a ^ 3; }
    protected void startApp() {
        long t = System.currentTimeMillis(); int s = 0; int[] a = new int[256];
        for (int i = 0; i < 2000000; i++) { a[i & 255] += i; s += a[(i * 7) & 255]; }
        long u = System.currentTimeMillis();
        for (int i = 0; i < 1000000; i++) s = f(s);
        System.out.println("loop " + (u - t) + "ms, calls " + (System.currentTimeMillis() - u) + "ms " + s);
    }
    protected void pauseApp() { }
    protected void destroyApp(boolean u) { }
}
