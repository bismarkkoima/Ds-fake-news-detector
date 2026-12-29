import java.io.*;
import java.util.*;
import javax.microedition.lcdui.*;
import javax.microedition.lcdui.game.*;
import javax.microedition.midlet.MIDlet;
import javax.microedition.rms.*;

/** Language, threading, and library checks. Prints one "ok"/"FAIL" line per check. */
public class CoreTest extends MIDlet {
    interface Shape { int area(); }
    static class Sq implements Shape { int s; Sq(int x) { s = x; } public int area() { return s * s; } }
    static class Big extends Sq { Big(int x) { super(x); } public int area() { return super.area() + 1; } }
    static class Lazy { static int hits; static { hits = 41; hits++; } }
    static int calls;
    static void is(String name, Object got, Object want) { System.out.println((want.equals(got) ? "ok " : "FAIL ") + name + " got=" + got + " want=" + want); }
    static void is(String n, long a, long b) { is(n, new Long(a), new Long(b)); }

    static int fin(int x) { try { if (x == 0) throw new RuntimeException("x"); return 1; } catch (RuntimeException e) { return 2; } finally { calls++; } }
    static int deep(int n) { return deep(n + 1) + 1; }

    protected void startApp() {
        is("int overflow", Integer.MAX_VALUE + 1, Integer.MIN_VALUE);
        is("imul", 123456789 * 987654321, -67153019);
        int m7 = -7, zero = 0; long big = 0x123456789ABCDEFL;
        is("div/mod", m7 / 2 * 100 + m7 % 3, -301);
        is("shifts", (m7 >>> 28) + (m7 >> 1) + (1 << 33), 15 - 4 + 2);
        is("long mul", big * 31, 0x123456789ABCDEFL * 31);
        is("long shr", -big >>> 5, (-0x123456789ABCDEFL) >>> 5);
        is("casts", (byte) 200 + (char) -1 + (short) 40000, -56 + 65535 - 25536);
        is("f2i", (int) 1e20f, Integer.MAX_VALUE);
        is("nan", (int) (0f / zero), 0);
        is("float str", "" + 1.1f + " " + 1.0e10 + " " + 100.0 + " " + 0.001f, "1.1 1.0E10 100.0 0.001");
        is("concat", "a" + 1 + 'c' + 2L + true + null, "a1c2truenull");
        is("poly", new Big(3).area() + new Sq(2).area(), 14);
        is("clinit", Lazy.hits, 42);
        is("finally", fin(0) * 10 + fin(1) + calls * 100, 221);
        try { int q = 1 / zero; is("div0", q, -1); } catch (ArithmeticException e) { is("div0", e.getMessage(), "/ by zero"); }
        try { int[][] m2 = new int[2][3]; m2[1][3] = 1; is("aioobe", 0, 1); } catch (ArrayIndexOutOfBoundsException e) { is("aioobe", 1, 1); }
        try { Object o = "s"; o = (Integer) o; is("cce", 0, 1); } catch (ClassCastException e) { is("cce", 1, 1); }
        try { ((String) null).length(); is("npe", 0, 1); } catch (NullPointerException e) { is("npe", 1, 1); }
        try { deep(0); } catch (StackOverflowError e) { is("soe", 1, 1); }
        try { Class.forName("nope.X"); is("cnfe", 0, 1); } catch (ClassNotFoundException e) { is("cnfe", 1, 1); }
        switch ("abc".charAt(1)) { case 'a': is("switch", 0, 1); break; case 'b': is("switch", 1, 1); break; default: is("switch", 2, 1); }
        switch (100000) { case 1: is("lookup", 0, 1); break; case 100000: is("lookup", 1, 1); }
        long l2 = 5; l2 += 3; long[] la = { 1, 2 }; la[1] += l2++; double[] da = { 1.5 }; da[0] *= 2;
        is("wide arr", la[1] * 10 + l2 + (long) da[0], 112);
        is("string", "Hello World".substring(6).replace('o', '0').toUpperCase().trim() + "a,b".indexOf(',') + "abc".compareTo("abd"), "W0RLD1-1");
        is("hash", "Hello".hashCode(), 69609650);
        is("intern", ("ab" + zero).intern() == "ab0" ? 1 : 0, 1);
        is("parse", Integer.parseInt("-7f", 16) + Integer.valueOf("12").intValue(), -115);
        is("hex", Integer.toHexString(-1) + Integer.toBinaryString(5), "ffffffff101");
        is("random", new Random(42).nextInt(), -1170105035);
        is("random n", new Random(42).nextInt(100), 30);
        Vector v = new Vector(); for (int i = 0; i < 30; i++) v.addElement(new Integer(i)); v.removeElementAt(3); v.insertElementAt("x", 0);
        is("vector", v.size() + "" + v.elementAt(4) + v.lastElement(), "30429");
        Hashtable h = new Hashtable(); for (int i = 0; i < 50; i++) h.put("k" + i, new Integer(i)); h.remove("k7");
        is("hashtable", h.size() + "" + h.get("k33") + h.get("k7"), "4933null");
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("GMT")); c.setTime(new Date(86400000L * 365)); is("calendar", c.get(Calendar.YEAR) * 100 + c.get(Calendar.DATE), 197101);
        try {
            ByteArrayOutputStream o = new ByteArrayOutputStream(); DataOutputStream d = new DataOutputStream(o);
            d.writeUTF("h\u00e9\u4e2d"); d.writeLong(-5); d.writeDouble(2.5); d.writeShort(-2);
            DataInputStream in = new DataInputStream(new ByteArrayInputStream(o.toByteArray()));
            is("data io", in.readUTF() + in.readLong() + in.readDouble() + in.readUnsignedShort(), "h\u00e9\u4e2d-52.565534");
            is("utf8", new String("\u00e9".getBytes("UTF-8"), "UTF-8"), "\u00e9");
        } catch (IOException e) { is("io", e, ""); }
        threads();
        rms();
        gfx();
        System.out.println("done");
    }

    static void threads() {
        final Object lock = new Object(); final int[] n = { 0 }; Thread[] t = new Thread[4];
        for (int i = 0; i < 4; i++) { t[i] = new Thread() { public void run() { for (int k = 0; k < 3000; k++) synchronized (lock) { int x = n[0]; if (k % 500 == 0) Thread.yield(); n[0] = x + 1; } } }; t[i].start(); }
        try { for (int i = 0; i < 4; i++) t[i].join(); } catch (InterruptedException e) { }
        is("sync", n[0], 12000);
        final Vector q = new Vector();
        new Thread() { public void run() { try { Thread.sleep(20); } catch (InterruptedException e) { } synchronized (q) { q.addElement("m"); q.notify(); } } }.start();
        long at = System.currentTimeMillis();
        synchronized (q) { while (q.isEmpty()) try { q.wait(); } catch (InterruptedException e) { } }
        is("wait/notify", System.currentTimeMillis() - at >= 19 ? 1 : 0, 1);
        final boolean[] hit = { false };
        Thread s = new Thread() { public void run() { try { Thread.sleep(100000); } catch (InterruptedException e) { hit[0] = true; } } };
        s.start(); Thread.yield(); s.interrupt();
        try { s.join(); } catch (InterruptedException e) { }
        is("interrupt", hit[0] ? 1 : 0, 1);
        final int[] ticks = { 0 }; final Timer timer = new Timer();
        timer.schedule(new TimerTask() { public void run() { if (++ticks[0] == 3) { timer.cancel(); synchronized (ticks) { ticks.notify(); } } } }, 1, 2);
        synchronized (ticks) { try { ticks.wait(1000); } catch (InterruptedException e) { } }
        is("timer", ticks[0], 3);
    }
    static void rms() {
        try {
            RecordStore r = RecordStore.openRecordStore("t", true);
            for (int i = 5; i > 0; i--) r.addRecord(new byte[] { (byte) i }, 0, 1);
            r.deleteRecord(2);
            RecordEnumeration e = r.enumerateRecords(null, new RecordComparator() { public int compare(byte[] a, byte[] b) { return a[0] < b[0] ? PRECEDES : a[0] > b[0] ? FOLLOWS : EQUIVALENT; } }, false);
            String s = ""; while (e.hasNextElement()) s += e.nextRecord()[0];
            is("rms sort", s, "1235");
            is("rms next", r.getNextRecordID(), 6);
            try { r.getRecord(2); is("rms invalid", 0, 1); } catch (InvalidRecordIDException x) { is("rms invalid", 1, 1); }
            r.closeRecordStore();
            RecordStore.deleteRecordStore("t");
        } catch (RecordStoreException e) { is("rms", e, ""); }
    }
    static int px(Image i, int x, int y) { int[] p = new int[1]; i.getRGB(p, 0, 1, x, y, 1, 1); return p[0]; }
    static void gfx() {
        int[] src = { 0xff000001, 0xff000002, 0xff000003, 0xff000004, 0xff000005, 0xff000006 };
        Image a = Image.createRGBImage(src, 3, 2, true);
        String want[] = { "123456", "456123", "321654", "654321", "142536", "415263", "362514", "635241" };
        for (int t = 0; t < 8; t++) {
            Image o = Image.createImage(a, 0, 0, 3, 2, t); int[] p = new int[6]; o.getRGB(p, 0, o.getWidth(), 0, 0, o.getWidth(), o.getHeight());
            String s = ""; for (int i = 0; i < 6; i++) s += p[i] & 255;
            is("transform " + t, s, want[t]);
        }
        Image b = Image.createImage(20, 20); Graphics g = b.getGraphics();
        g.setColor(0xff0000); g.translate(2, 2); g.setClip(0, 0, 5, 5); g.fillRect(-10, -10, 100, 100);
        is("clip", (px(b, 2, 2) == 0xffff0000 ? 1 : 0) + (px(b, 7, 7) == -1 ? 2 : 0) + (px(b, 1, 1) == -1 ? 4 : 0), 7);
        Image half = Image.createRGBImage(new int[] { 0x80000000 }, 1, 1, true);
        g.drawImage(half, 0, 0, 0); is("blend", px(b, 2, 2) >> 16 & 255, 127);
        Image dot = Image.createRGBImage(new int[] { 0, 0, 0, 0xffffffff }, 2, 2, true);
        Sprite s1 = new Sprite(dot), s2 = new Sprite(dot); s2.setPosition(1, 1);
        is("collide", (s1.collidesWith(s2, false) ? 1 : 0) + (s1.collidesWith(s2, true) ? 2 : 0), 1);
        s2.setTransform(Sprite.TRANS_ROT180); is("refpixel", s2.getRefPixelX(), 1);
        TiledLayer tl = new TiledLayer(3, 3, a, 1, 1); tl.setCell(1, 1, 5); tl.paint(b.getGraphics()); is("tiles", px(b, 1, 1), 0xff000005);
    }
    protected void pauseApp() { }
    protected void destroyApp(boolean u) { }
}
