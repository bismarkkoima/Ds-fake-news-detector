package java.io;

public class PrintStream extends OutputStream {
    private final OutputStream out;
    private StringBuffer line = new StringBuffer();
    public PrintStream(OutputStream o) { out = o; }
    private static native void log(String s);
    public void write(int b) { print((char) (b & 255)); }
    public boolean checkError() { return false; }
    public void flush() { }
    public void close() { }
    public synchronized void print(String s) {
        if (out != null) { try { out.write(String.valueOf((Object) s).getBytes()); } catch (IOException e) { } return; }
        line.append(s);
        String t = line.toString();
        int i = t.lastIndexOf('\n');
        if (i >= 0) { log(t.substring(0, i)); line = new StringBuffer(t.substring(i + 1)); }
    }
    public void print(Object v) { print(String.valueOf(v)); }
    public void print(char[] v) { print(new String(v)); }
    public void print(boolean v) { print(String.valueOf(v)); }
    public void print(char v) { print(String.valueOf(v)); }
    public void print(int v) { print(String.valueOf(v)); }
    public void print(long v) { print(String.valueOf(v)); }
    public void print(float v) { print(String.valueOf(v)); }
    public void print(double v) { print(String.valueOf(v)); }
    public void println() { print("\n"); }
    public void println(String v) { print(v + "\n"); }
    public void println(Object v) { println(String.valueOf(v)); }
    public void println(char[] v) { println(new String(v)); }
    public void println(boolean v) { println(String.valueOf(v)); }
    public void println(char v) { println(String.valueOf(v)); }
    public void println(int v) { println(String.valueOf(v)); }
    public void println(long v) { println(String.valueOf(v)); }
    public void println(float v) { println(String.valueOf(v)); }
    public void println(double v) { println(String.valueOf(v)); }
}
