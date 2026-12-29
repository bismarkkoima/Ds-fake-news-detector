package java.lang;

public class Throwable {
    private String message;
    public Throwable() { fill(); }
    public Throwable(String m) { message = m; fill(); }
    private native void fill();
    private native String trace();
    public String getMessage() { return message; }
    public String toString() { return message == null ? getClass().getName() : getClass().getName() + ": " + message; }
    public void printStackTrace() { System.err.println(this + "\n" + trace()); }
}
