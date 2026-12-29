package java.util;

public class Hashtable {
    static class Entry { int hash; Object key, value; Entry next; }
    private Entry[] table;
    private int count;
    public Hashtable() { this(11); }
    public Hashtable(int n) { table = new Entry[Math.max(1, n)]; }
    private Entry find(Object k) {
        int h = k.hashCode();
        for (Entry e = table[(h & 0x7fffffff) % table.length]; e != null; e = e.next) if (e.hash == h && e.key.equals(k)) return e;
        return null;
    }
    public int size() { return count; }
    public boolean isEmpty() { return count == 0; }
    public synchronized Object get(Object k) { Entry e = find(k); return e == null ? null : e.value; }
    public synchronized boolean containsKey(Object k) { return find(k) != null; }
    public synchronized boolean contains(Object v) {
        if (v == null) throw new NullPointerException();
        for (int i = 0; i < table.length; i++) for (Entry e = table[i]; e != null; e = e.next) if (v.equals(e.value)) return true;
        return false;
    }
    protected void rehash() {
        Entry[] old = table;
        table = new Entry[old.length * 2 + 1];
        for (int i = 0; i < old.length; i++) for (Entry e = old[i], n; e != null; e = n) {
            n = e.next;
            int k = (e.hash & 0x7fffffff) % table.length;
            e.next = table[k];
            table[k] = e;
        }
    }
    public synchronized Object put(Object k, Object v) {
        if (v == null) throw new NullPointerException();
        Entry e = find(k);
        if (e != null) { Object o = e.value; e.value = v; return o; }
        if (count >= table.length * 3 / 4) rehash();
        e = new Entry();
        e.hash = k.hashCode(); e.key = k; e.value = v;
        int i = (e.hash & 0x7fffffff) % table.length;
        e.next = table[i];
        table[i] = e;
        count++;
        return null;
    }
    public synchronized Object remove(Object k) {
        int h = k.hashCode(), i = (h & 0x7fffffff) % table.length;
        for (Entry e = table[i], p = null; e != null; p = e, e = e.next) if (e.hash == h && e.key.equals(k)) {
            if (p == null) table[i] = e.next; else p.next = e.next;
            count--;
            return e.value;
        }
        return null;
    }
    public synchronized void clear() { for (int i = 0; i < table.length; i++) table[i] = null; count = 0; }
    private synchronized Enumeration list(boolean keys) {
        Vector v = new Vector(count + 1);
        for (int i = 0; i < table.length; i++) for (Entry e = table[i]; e != null; e = e.next) v.addElement(keys ? e.key : e.value);
        return v.elements();
    }
    public Enumeration keys() { return list(true); }
    public Enumeration elements() { return list(false); }
    public synchronized String toString() {
        StringBuffer b = new StringBuffer("{");
        for (Enumeration k = keys(); k.hasMoreElements(); ) {
            Object o = k.nextElement();
            b.append(o).append("=").append(get(o)).append(k.hasMoreElements() ? ", " : "");
        }
        return b.append("}").toString();
    }
}
