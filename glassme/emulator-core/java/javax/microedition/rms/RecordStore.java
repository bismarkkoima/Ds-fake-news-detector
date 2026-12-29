package javax.microedition.rms;

import java.util.Vector;

public class RecordStore {
    public static final int AUTHMODE_PRIVATE = 0, AUTHMODE_ANY = 1;
    private static final Vector stores = new Vector();
    private final String name;
    private int opens;
    private final Vector listeners = new Vector();
    private RecordStore(String n) { name = n; }

    private static native boolean exists(String n);
    private static native void create(String n);
    private static native void drop(String n);
    private static native String[] names();
    private static native int[] ids(String n);
    private static native byte[] read(String n, int id);
    private static native void write(String n, int id, byte[] d);
    private static native void remove(String n, int id);
    /** 0 next id, 1 version, 2 size in bytes. */
    private static native int info(String n, int what);
    private static native long modified(String n);

    public static RecordStore openRecordStore(String n, boolean make) throws RecordStoreException, RecordStoreFullException, RecordStoreNotFoundException {
        if (n == null || n.length() == 0 || n.length() > 32) throw new IllegalArgumentException();
        synchronized (stores) {
            if (!exists(n)) { if (!make) throw new RecordStoreNotFoundException(n); create(n); }
            for (int i = 0; i < stores.size(); i++) {
                RecordStore s = (RecordStore) stores.elementAt(i);
                if (s.name.equals(n)) { s.opens++; return s; }
            }
            RecordStore s = new RecordStore(n);
            s.opens = 1;
            stores.addElement(s);
            return s;
        }
    }
    public static RecordStore openRecordStore(String n, boolean make, int auth, boolean w) throws RecordStoreException, RecordStoreFullException, RecordStoreNotFoundException { return openRecordStore(n, make); }
    public static RecordStore openRecordStore(String n, String vendor, String suite) throws RecordStoreException, RecordStoreNotFoundException { return openRecordStore(n, false); }
    public static void deleteRecordStore(String n) throws RecordStoreException, RecordStoreNotFoundException {
        if (!exists(n)) throw new RecordStoreNotFoundException(n);
        for (int i = 0; i < stores.size(); i++) if (((RecordStore) stores.elementAt(i)).name.equals(n)) throw new RecordStoreException("Record store is open");
        drop(n);
    }
    public static String[] listRecordStores() { String[] s = names(); return s.length == 0 ? null : s; }
    private void open() throws RecordStoreNotOpenException { if (opens <= 0) throw new RecordStoreNotOpenException(name); }
    private byte[] need(int id) throws RecordStoreNotOpenException, InvalidRecordIDException {
        open();
        byte[] b = read(name, id);
        if (b == null) throw new InvalidRecordIDException("" + id);
        return b;
    }
    public void closeRecordStore() throws RecordStoreNotOpenException, RecordStoreException { open(); if (--opens == 0) stores.removeElement(this); }
    public String getName() throws RecordStoreNotOpenException { open(); return name; }
    public int getVersion() throws RecordStoreNotOpenException { open(); return info(name, 1); }
    public int getNumRecords() throws RecordStoreNotOpenException { open(); return ids(name).length; }
    public int getSize() throws RecordStoreNotOpenException { open(); return info(name, 2); }
    public int getSizeAvailable() throws RecordStoreNotOpenException { open(); return 1 << 20; }
    public long getLastModified() throws RecordStoreNotOpenException { open(); return modified(name); }
    public int getNextRecordID() throws RecordStoreNotOpenException, RecordStoreException { open(); return info(name, 0); }
    public void setMode(int auth, boolean w) { }
    public void addRecordListener(RecordListener l) { if (!listeners.contains(l)) listeners.addElement(l); }
    public void removeRecordListener(RecordListener l) { listeners.removeElement(l); }
    private void changed(int what, int id) {
        for (int i = 0; i < listeners.size(); i++) {
            RecordListener l = (RecordListener) listeners.elementAt(i);
            if (what == 0) l.recordAdded(this, id); else if (what == 1) l.recordChanged(this, id); else l.recordDeleted(this, id);
        }
    }
    private static byte[] cut(byte[] d, int off, int len) { byte[] b = new byte[len]; if (len > 0) System.arraycopy(d, off, b, 0, len); return b; }
    public int addRecord(byte[] d, int off, int len) throws RecordStoreNotOpenException, RecordStoreException, RecordStoreFullException {
        open();
        int id = info(name, 0);
        write(name, id, cut(d, off, len));
        changed(0, id);
        return id;
    }
    public void setRecord(int id, byte[] d, int off, int len) throws RecordStoreNotOpenException, InvalidRecordIDException, RecordStoreException, RecordStoreFullException {
        need(id); write(name, id, cut(d, off, len)); changed(1, id);
    }
    public void deleteRecord(int id) throws RecordStoreNotOpenException, InvalidRecordIDException, RecordStoreException { need(id); remove(name, id); changed(2, id); }
    public byte[] getRecord(int id) throws RecordStoreNotOpenException, InvalidRecordIDException, RecordStoreException { byte[] b = need(id); return b.length == 0 ? null : b; }
    public int getRecord(int id, byte[] to, int off) throws RecordStoreNotOpenException, InvalidRecordIDException, RecordStoreException { byte[] b = need(id); System.arraycopy(b, 0, to, off, b.length); return b.length; }
    public int getRecordSize(int id) throws RecordStoreNotOpenException, InvalidRecordIDException, RecordStoreException { return need(id).length; }
    public RecordEnumeration enumerateRecords(RecordFilter f, RecordComparator c, boolean keep) throws RecordStoreNotOpenException { open(); return new Records(this, f, c, keep); }

    static class Records implements RecordEnumeration, RecordListener {
        private RecordStore s; private RecordFilter f; private RecordComparator c;
        private int[] ids; private int at; private boolean keep;
        Records(RecordStore a, RecordFilter b, RecordComparator d, boolean k) { s = a; f = b; c = d; rebuild(); keepUpdated(k); }
        public void rebuild() {
            int[] all = RecordStore.ids(s.name), out = new int[all.length];
            int n = 0;
            for (int i = 0; i < all.length; i++) {
                byte[] b = f == null && c == null ? null : read(s.name, all[i]);
                if (f != null && !f.matches(b)) continue;
                int k = n;
                if (c != null) for (; k > 0 && c.compare(read(s.name, out[k - 1]), b) == RecordComparator.FOLLOWS; k--) out[k] = out[k - 1];
                out[k] = all[i];
                n++;
            }
            ids = new int[n];
            System.arraycopy(out, 0, ids, 0, n);
            at = 0;
        }
        public int numRecords() { return ids.length; }
        public boolean hasNextElement() { return at < ids.length; }
        public boolean hasPreviousElement() { return at > 0; }
        public int nextRecordId() throws InvalidRecordIDException { if (at >= ids.length) throw new InvalidRecordIDException(); return ids[at++]; }
        public int previousRecordId() throws InvalidRecordIDException { if (at <= 0) throw new InvalidRecordIDException(); return ids[--at]; }
        public byte[] nextRecord() throws RecordStoreException { return s.getRecord(nextRecordId()); }
        public byte[] previousRecord() throws RecordStoreException { return s.getRecord(previousRecordId()); }
        public void reset() { at = 0; }
        public void keepUpdated(boolean k) { if (k) s.addRecordListener(this); else s.removeRecordListener(this); keep = k; }
        public boolean isKeptUpdated() { return keep; }
        public void destroy() { if (s != null) s.removeRecordListener(this); ids = new int[0]; }
        public void recordAdded(RecordStore r, int id) { rebuild(); }
        public void recordChanged(RecordStore r, int id) { rebuild(); }
        public void recordDeleted(RecordStore r, int id) { rebuild(); }
    }
}
