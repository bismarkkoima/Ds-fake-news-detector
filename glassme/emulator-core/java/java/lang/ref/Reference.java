package java.lang.ref;

public abstract class Reference {
    private Object o;
    Reference(Object x) { o = x; }
    public Object get() { return o; }
    public void clear() { o = null; }
}
