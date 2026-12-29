package java.lang;

public final class Class {
    private Class() { }
    public static native Class forName(String name) throws ClassNotFoundException;
    public native Object newInstance() throws InstantiationException, IllegalAccessException;
    public native String getName();
    public native boolean isInstance(Object o);
    public native boolean isAssignableFrom(Class c);
    public native boolean isInterface();
    public native boolean isArray();
    private native byte[] resource(String name);
    public java.io.InputStream getResourceAsStream(String name) {
        byte[] b = resource(name);
        return b == null ? null : new java.io.ByteArrayInputStream(b);
    }
    public String toString() { return (isInterface() ? "interface " : "class ") + getName(); }
}
