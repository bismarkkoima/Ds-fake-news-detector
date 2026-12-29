package java.util;

public class Vector {
    protected Object[] elementData;
    protected int elementCount, capacityIncrement;
    public Vector() { this(10, 0); }
    public Vector(int n) { this(n, 0); }
    public Vector(int n, int inc) { elementData = new Object[n]; capacityIncrement = inc; }
    private void check(int i, int max) { if (i < 0 || i >= max) throw new ArrayIndexOutOfBoundsException("" + i); }
    public synchronized void ensureCapacity(int n) {
        if (n <= elementData.length) return;
        int k = elementData.length;
        Object[] d = new Object[Math.max(n, capacityIncrement > 0 ? k + capacityIncrement : k * 2)];
        System.arraycopy(elementData, 0, d, 0, elementCount);
        elementData = d;
    }
    public void trimToSize() { }
    public synchronized void setSize(int n) {
        ensureCapacity(n);
        for (int i = n; i < elementCount; i++) elementData[i] = null;
        elementCount = n;
    }
    public int capacity() { return elementData.length; }
    public int size() { return elementCount; }
    public boolean isEmpty() { return elementCount == 0; }
    public boolean contains(Object o) { return indexOf(o, 0) >= 0; }
    public int indexOf(Object o) { return indexOf(o, 0); }
    public synchronized int indexOf(Object o, int from) {
        for (int i = from; i < elementCount; i++) if (o == null ? elementData[i] == null : o.equals(elementData[i])) return i;
        return -1;
    }
    public int lastIndexOf(Object o) { return lastIndexOf(o, elementCount - 1); }
    public synchronized int lastIndexOf(Object o, int from) {
        for (int i = from; i >= 0; i--) if (o == null ? elementData[i] == null : o.equals(elementData[i])) return i;
        return -1;
    }
    public synchronized Object elementAt(int i) { check(i, elementCount); return elementData[i]; }
    public synchronized Object firstElement() { if (elementCount == 0) throw new NoSuchElementException(); return elementData[0]; }
    public synchronized Object lastElement() { if (elementCount == 0) throw new NoSuchElementException(); return elementData[elementCount - 1]; }
    public synchronized void setElementAt(Object o, int i) { check(i, elementCount); elementData[i] = o; }
    public synchronized void removeElementAt(int i) {
        check(i, elementCount);
        System.arraycopy(elementData, i + 1, elementData, i, --elementCount - i);
        elementData[elementCount] = null;
    }
    public synchronized void insertElementAt(Object o, int i) {
        check(i, elementCount + 1);
        ensureCapacity(elementCount + 1);
        System.arraycopy(elementData, i, elementData, i + 1, elementCount++ - i);
        elementData[i] = o;
    }
    public synchronized void addElement(Object o) { ensureCapacity(elementCount + 1); elementData[elementCount++] = o; }
    public synchronized boolean removeElement(Object o) { int i = indexOf(o, 0); if (i < 0) return false; removeElementAt(i); return true; }
    public synchronized void removeAllElements() { for (int i = 0; i < elementCount; i++) elementData[i] = null; elementCount = 0; }
    public synchronized void copyInto(Object[] a) { System.arraycopy(elementData, 0, a, 0, elementCount); }
    public Enumeration elements() { return new VectorEnum(this); }
    public synchronized String toString() {
        StringBuffer b = new StringBuffer("[");
        for (int i = 0; i < elementCount; i++) b.append(i > 0 ? ", " : "").append(elementData[i]);
        return b.append("]").toString();
    }
}
class VectorEnum implements Enumeration {
    private final Vector v;
    private int i;
    VectorEnum(Vector x) { v = x; }
    public boolean hasMoreElements() { return i < v.size(); }
    public Object nextElement() { if (i >= v.size()) throw new NoSuchElementException(); return v.elementAt(i++); }
}
